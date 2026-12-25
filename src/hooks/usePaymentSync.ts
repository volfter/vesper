import NetInfo from '@react-native-community/netinfo';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  ensureWorkspace,
  fetchWorkspaceSnapshot,
  joinWorkspaceByCode,
  pushOccurrences,
  pushPayments,
  softDeletePayments,
  subscribeToWorkspace,
  type WorkspaceInfo,
  type WorkspaceSnapshot,
} from '@/lib/cloudApi';
import { buildPaymentRow } from '@/lib/cloudModel';
import { isForeignWorkspaceCache, mergeRemote, type CloudData } from '@/lib/cloudMerge';
import { describeError } from '@/lib/errors';
import { rekeyPaymentIds } from '@/lib/ids';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { clearAllData } from '@/storage/localStore';
import {
  applyPushResult,
  countPendingChanges,
  loadCloudLink,
  loadSyncMeta,
  markAllPaymentsDirty,
  rekeySyncEntries,
  resetSyncMeta,
  saveCloudLink,
  saveRemotePayments,
  saveSyncMeta,
  trackOccurrences,
  type CloudLink,
} from '@/storage/syncStore';
import type { Payment } from '@/types';
import { paymentDefaults } from '@/utils/paymentValues';
import { isUUID } from '@/utils/uuid';

export type SyncStatus = 'local' | 'disabled' | 'offline' | 'syncing' | 'synced' | 'error';

/**
 * Заблокированная синхронизация, которая ждёт явного решения пользователя (#71).
 * Пока конфликт активен, ничего не загружается, не сливается и не очищается.
 */
export interface MergeConflict {
  type: 'merge-conflict';
  localCount: number;
  remoteCount: number;
}

/** Локальный кэш принадлежит воркспейсу, к которому этот аккаунт не может подключиться. */
export interface WorkspaceMismatchConflict {
  type: 'workspace-mismatch';
  dirtyCount: number;
  hasUnsyncedChanges: boolean;
  lastSyncedAt: string | null;
}

export type SyncConflict = MergeConflict | WorkspaceMismatchConflict;

/** Снапшот, который провайдер принимает после pull. */
export interface SyncSnapshot {
  payments: Payment[];
  paid: CloudData['paid'];
  amounts: CloudData['amounts'];
}

export interface PaymentSyncOptions {
  userId: string | null;
  syncEnabled: boolean;
  isHydrated: boolean;
  /** Демо-данные не покидают устройство, пока пользователь сам не решит их перенести. */
  isDemoData: boolean;
  data: CloudData;
  applyRemote: (next: SyncSnapshot) => void;
  /**
   * Перештамповывает локальные записи id воркспейса из облака (и перевыпускает
   * легаси-id в uuid). Возвращает размеченные данные, чтобы вызывающий мог
   * слить их, не дожидаясь коммита React, либо `null`, если ничего не изменилось.
   */
  bindWorkspace: (workspaceId: string, userId: string, explicitTransfer?: boolean) => CloudData | null;
}

export interface PaymentSync {
  status: SyncStatus;
  isSyncing: boolean;
  workspaceId: string | null;
  inviteCode: string | null;
  role: string | null;
  lastSyncedAt: string | null;
  error: string | null;
  /** Выставлено, пока синхронизация ждёт, когда пользователь разрулит конфликт (#71). */
  syncConflict: SyncConflict | null;
  syncNow: () => void;
  joinWorkspace: (code: string) => Promise<void>;
  markAllDirty: () => Promise<void>;
  /** merge-conflict: берём локальные гостевые записи в облачный воркспейс. */
  resolveWithMerge: () => Promise<void>;
  /** merge-conflict: выбрасываем локальные гостевые записи и берём облачный снапшот. */
  resolveWithCloud: () => Promise<void>;
  /** workspace-mismatch: стираем чужой кэш и подключаемся к этому аккаунту. */
  resetAndConnectWorkspace: () => Promise<void>;
  /** Закрыть конфликт и вернуть устройство в гостевой режим, сохранив данные. */
  cancelSyncConflict: () => Promise<void>;
}

type SyncReason = 'manual' | 'push';

const PUSH_DEBOUNCE_MS = 600;
const PULL_DEBOUNCE_MS = 700;

/**
 * Движок синхронизации с приоритетом локальных данных.
 *
 * Каждое изменение сразу ложится в AsyncStorage; этот хук только фоном
 * отправляет очередь неотправленного в Supabase и подмешивает правки партнёра
 * обратно в локальный кэш. Интерфейс он никогда не блокирует.
 */
export function usePaymentSync(options: PaymentSyncOptions): PaymentSync {
  const [link, setLink] = useState<CloudLink | null>(null);
  const [phase, setPhase] = useState<'idle' | 'syncing' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isOnline, setOnline] = useState(true);
  const [conflict, setConflict] = useState<SyncConflict | null>(null);

  const optionsRef = useRef(options);
  const linkRef = useRef<CloudLink | null>(null);
  const runningRef = useRef(false);
  const rerunRef = useRef(false);
  const onlineRef = useRef(true);
  const pullTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectionVersionRef = useRef(0);
  const selectingRef = useRef(false);
  const conflictRef = useRef<SyncConflict | null>(null);
  /** Воркспейс, найденный для вошедшего аккаунта, пока висит несовпадение. */
  const mismatchLinkRef = useRef<CloudLink | null>(null);

  const updateConflict = useCallback((next: SyncConflict | null) => {
    conflictRef.current = next;
    setConflict(next);
  }, []);

  useEffect(() => {
    if (optionsRef.current.userId !== options.userId || optionsRef.current.syncEnabled !== options.syncEnabled) {
      selectionVersionRef.current += 1;
      linkRef.current = null;
      mismatchLinkRef.current = null;
      updateConflict(null);
    }
    optionsRef.current = options;
  }, [options, updateConflict]);

  /** Ставит синхронизацию на паузу и сообщает, что кэш принадлежит чужому воркспейсу. */
  const pauseForWorkspaceMismatch = useCallback(async (link: CloudLink) => {
    const meta = await loadSyncMeta();
    const dirtyCount = countPendingChanges(meta);
    mismatchLinkRef.current = link;
    updateConflict({
      type: 'workspace-mismatch',
      dirtyCount,
      hasUnsyncedChanges: dirtyCount > 0,
      lastSyncedAt: meta.lastSyncedAt,
    });
  }, [updateConflict]);

  /** Один проход: убедиться в воркспейсе → pull → merge → отправить очередь. */
  const performSync = useCallback(async (reason: SyncReason) => {
    const current = optionsRef.current;
    const userId = current.userId;
    const selectionVersion = selectionVersionRef.current;
    if (selectingRef.current || !onlineRef.current || conflictRef.current !== null) return;
    const sessionIsCurrent = () => optionsRef.current.userId === userId &&
      optionsRef.current.syncEnabled && selectionVersionRef.current === selectionVersion;
    if (!isSupabaseConfigured || userId === null || !current.syncEnabled || !current.isHydrated) {
      return;
    }
    if (reason === 'push') {
      const pending = await loadSyncMeta();
      if (countPendingChanges(pending) === 0) {
        return;
      }
    }

    setPhase('syncing');
    setError(null);

    if (!sessionIsCurrent()) return;
    let activeLink = linkRef.current;
    // Связка в памяти принадлежит либо уже завершённому проходу, либо конфликту,
    // который пользователь как раз решает, поэтому сверять с гостевыми записями
    // нужно только при новом выборе аккаунта.
    let linkRestored = activeLink !== null && activeLink.userId === userId;
    let pendingLink: CloudLink | null = null;
    if (activeLink === null || activeLink.userId !== userId) {
      // Вычисляем после того, как известна личность: ранний гостевой рендер не должен
      // сбрасывать выбранный общий воркспейс или гоняться с бутстрапом воркспейса владельца.
      const cached = await loadCloudLink(userId);
      if (!sessionIsCurrent()) return;
      const cachedBudgets = [...new Set(optionsRef.current.data.payments
        .map((payment) => payment.workspaceId).filter(isUUID))];
      if (!cached && cachedBudgets.length > 1) {
        throw new Error('The cache contains multiple workspaces. Select a workspace explicitly.');
      }
      const preferred = cached?.workspaceId ?? cachedBudgets[0];
      let info: WorkspaceInfo;
      if (preferred) {
        try {
          info = await ensureWorkspace(userId, preferred);
        } catch (caught) {
          // Закэшированный бюджет другого аккаунта — не тупик: находим собственный
          // воркспейс этого аккаунта и ниже сообщаем о несовпадении.
          if (cached) throw caught;
          info = await ensureWorkspace(userId);
          if (!sessionIsCurrent()) return;
        }
      } else {
        info = await ensureWorkspace(userId);
      }
      if (!sessionIsCurrent()) return;
      if (cached && info.workspaceId !== preferred) {
        throw new Error('The selected workspace could not be restored.');
      }
      const resolvedLink: CloudLink = { ...info, userId };
      if (isForeignWorkspaceCache(optionsRef.current.data.payments, info.workspaceId)) {
        // Автоматический вход никогда не перепривязывает кэш чужого воркспейса.
        await pauseForWorkspaceMismatch(resolvedLink);
        return;
      }
      activeLink = resolvedLink;
      linkRestored = cached !== null;
      pendingLink = resolvedLink;
      linkRef.current = activeLink;
      setLink(activeLink);
    }

    if (!sessionIsCurrent() || activeLink === null) return;
    if (optionsRef.current.isDemoData) {
      // Восстанавливаем выбор для ручной миграции, но демо-данные не синхронизируем.
      if (pendingLink !== null) await saveCloudLink(pendingLink);
      setPhase('idle');
      return;
    }
    const workspaceId = activeLink.workspaceId;
    const isCurrent = () => sessionIsCurrent() && !optionsRef.current.isDemoData &&
      linkRef.current === activeLink;
    const remote = await fetchWorkspaceSnapshot(workspaceId);
    if (!isCurrent()) return;

    // Снимаем после ожидания сети: правки, сделанные во время pull, должны победить.
    const source = optionsRef.current.data;
    if (isForeignWorkspaceCache(source.payments, workspaceId)) {
      await pauseForWorkspaceMismatch({ ...activeLink, userId });
      return;
    }
    const guestCount = source.payments.filter((payment) => !isUUID(payment.workspaceId)).length;
    if (!linkRestored && guestCount > 0 && remote.payments.length > 0) {
      // Никогда не объединяем гостевые записи с непустым облачным бюджетом за
      // спиной пользователя: пусть UI спросит, слить или взять облако.
      updateConflict({
        type: 'merge-conflict',
        localCount: source.payments.length,
        remoteCount: remote.payments.length,
      });
      return;
    }
    if (pendingLink !== null) {
      await saveCloudLink(pendingLink);
      pendingLink = null;
    }
    let localData = optionsRef.current.bindWorkspace(workspaceId, userId) ?? source;
    const sourceChanged = () => {
      const latest = optionsRef.current.data;
      return latest.payments !== source.payments || latest.paid !== source.paid ||
        latest.amounts !== source.amounts;
    };

    // Перед загрузкой: один не-uuid id (легаси-слаг демо
    // или старый JSON-экспорт) заставит Postgres отклонить всю пачку с
    // `22P02 invalid input syntax for type uuid`. Перевыпуск идёт до
    // merge, поэтому элементы очереди, которые всё ещё ссылаются на старый слаг,
    // тоже переписываются, а не отбрасываются как «неизвестный id».
    const rekeyed = rekeyPaymentIds(localData.payments, localData.paid, localData.amounts);
    if (rekeyed.changed) {
      localData = {
        payments: rekeyed.payments,
        paid: rekeyed.paid,
        amounts: rekeyed.amounts,
      };
      await rekeySyncEntries(rekeyed.remap);
      await markAllPaymentsDirty(rekeyed.payments.map((payment) => payment.id));
    }

    const metaBefore = await loadSyncMeta();
    if (!isCurrent()) return;
    if (sourceChanged()) {
      rerunRef.current = true;
      return;
    }
    const merged = mergeRemote(localData, remote, metaBefore);

    if (merged.forceUpload.length > 0) {
      await markAllPaymentsDirty(merged.forceUpload);
    }

    await trackOccurrences(remote.occurrenceVersions ?? {}, merged.occurrenceChanges);
    const pushMeta = await loadSyncMeta();
    if (!isCurrent()) return;
    if (sourceChanged()) {
      rerunRef.current = true;
      return;
    }
    const occurrenceSnapshot = { ...metaBefore.occurrenceDirty };
    for (const [id, fields] of Object.entries(merged.occurrenceChanges)) {
      occurrenceSnapshot[id] = { ...occurrenceSnapshot[id], ...fields };
    }
    optionsRef.current.applyRemote(merged);
    // Держим своё представление в синхроне до коммита React: следующий проход
    // (победители по occurrences от сервера) должен сливать с только что принятыми данными.
    optionsRef.current = {
      ...optionsRef.current,
      data: { payments: merged.payments, paid: merged.paid, amounts: merged.amounts },
    };
    const byId = new Map(merged.payments.map((payment) => [payment.id, payment]));

    const paymentRows = Object.keys(pushMeta.dirty)
      .map((id) => byId.get(id))
      .filter((payment): payment is Payment => payment !== undefined)
      .map((payment) => buildPaymentRow(payment, workspaceId, userId));
    await pushPayments(paymentRows);
    if (!isCurrent()) return;
    // Старые надгробия не могут адресовать облачную строку: их id никогда не были
    // валидными uuid, так что отправка упадёт так же. `applyPushResult` ниже
    // всё равно уберёт их из очереди.
    const tombstoneIds = Object.keys(pushMeta.tombstones).filter((id) => isUUID(id));
    await softDeletePayments(tombstoneIds, workspaceId);
    if (!isCurrent()) return;

    const hasOccurrenceChanges = Object.keys(merged.occurrenceChanges).length > 0;
    if (hasOccurrenceChanges) {
      await pushOccurrences(merged.paid, merged.amounts, byId, workspaceId, merged.occurrenceChanges);
    }

    if (!isCurrent()) return;
    const finished = await applyPushResult(
      { ...pushMeta, occurrenceDirty: occurrenceSnapshot }, new Date().toISOString(),
    );
    await saveRemotePayments(merged.payments.map((payment) => payment.id));
    setLastSyncedAt(finished.lastSyncedAt);
    // Читаем обратно серверных победителей конфликтов, включая коммиты после нашего pull.
    if (hasOccurrenceChanges) rerunRef.current = true;
    setPhase('idle');
  }, [pauseForWorkspaceMismatch, updateConflict]);

  const runSync = useCallback(
    async (reason: SyncReason) => {
      if (runningRef.current) {
        // Изменение пришло, пока запрос был в полёте: запускаем ещё один проход.
        rerunRef.current = true;
        return;
      }
      runningRef.current = true;
      try {
        let nextReason: SyncReason = reason;
        for (let guard = 0; guard < 4; guard += 1) {
          rerunRef.current = false;
          try {
            await performSync(nextReason);
          } catch (caught) {
            setPhase('error');
            setError(describeError(caught));
          }
          if (!rerunRef.current || !onlineRef.current) {
            break;
          }
          nextReason = 'manual';
        }
      } finally {
        setPhase((value) => value === 'syncing' ? 'idle' : value);
        runningRef.current = false;
      }
    },
    [performSync],
  );

  const syncNow = useCallback(() => {
    void runSync('manual');
  }, [runSync]);

  const schedulePull = useCallback(() => {
    if (pullTimerRef.current !== null) {
      clearTimeout(pullTimerRef.current);
    }
    pullTimerRef.current = setTimeout(() => {
      pullTimerRef.current = null;
      void runSync('manual');
    }, PULL_DEBOUNCE_MS);
  }, [runSync]);

  // Закэшированная связка + время последней синхронизации + наличие сети.
  useEffect(() => {
    let cancelled = false;
    void loadSyncMeta().then((meta) => {
      if (!cancelled) setLastSyncedAt(meta.lastSyncedAt);
    });

    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected !== false && state.isInternetReachable !== false;
      const reconnected = online && !onlineRef.current;
      onlineRef.current = online;
      setOnline(online);
      if (reconnected) void runSync('push');
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [runSync]);

  // Старт и вход: тянем воркспейс, затем отправляем всё, что в очереди.
  useEffect(() => {
    if (!options.isHydrated || options.userId === null || !options.syncEnabled) {
      return;
    }
    void Promise.resolve().then(() => runSync('manual'));
  }, [options.isHydrated, options.userId, options.syncEnabled, runSync]);

  // Любая локальная правка планирует фоновую отправку (UI уже обновлён).
  useEffect(() => {
    if (!options.isHydrated || options.userId === null || !options.syncEnabled) {
      return;
    }
    const timer = setTimeout(() => {
      void runSync('push');
    }, PUSH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [
    options.data.payments,
    options.data.paid,
    options.data.amounts,
    options.isHydrated,
    options.userId,
    options.syncEnabled,
    runSync,
  ]);

  // Правки партнёра приходят через Postgres Changes.
  useEffect(() => {
    const workspaceId = link?.workspaceId;
    if (
      !workspaceId ||
      options.userId === null ||
      !options.syncEnabled ||
      !isOnline ||
      options.isDemoData
    ) {
      return;
    }
    return subscribeToWorkspace(workspaceId, () => schedulePull());
  }, [
    link?.workspaceId,
    options.userId,
    options.syncEnabled,
    options.isDemoData,
    isOnline,
    schedulePull,
  ]);

  // Возврат в приложение — самый дешёвый момент догнать изменения.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        schedulePull();
      }
    });
    return () => subscription.remove();
  }, [schedulePull]);

  useEffect(
    () => () => {
      if (pullTimerRef.current !== null) {
        clearTimeout(pullTimerRef.current);
        pullTimerRef.current = null;
      }
    },
    [],
  );

  const joinWorkspace = useCallback(
    async (code: string) => {
      const current = optionsRef.current;
      if (current.userId === null) {
        throw new Error('Сначала войди в аккаунт');
      }
      const selectionVersion = ++selectionVersionRef.current;
      selectingRef.current = true;
      setPhase('syncing');
      setError(null);
      try {
        const info = await joinWorkspaceByCode(code);
        if (optionsRef.current.userId !== current.userId || selectionVersionRef.current !== selectionVersion) {
          throw new Error('The account changed while selecting a workspace.');
        }
        const nextLink: CloudLink = { ...info, userId: current.userId };
        // Вход по коду — явный перенос, автоматический вход — никогда.
        const bound = optionsRef.current.bindWorkspace(nextLink.workspaceId, current.userId, true);
        if (bound) optionsRef.current = { ...optionsRef.current, data: bound };
        linkRef.current = nextLink;
        setLink(nextLink);
        await saveCloudLink(nextLink);
        selectingRef.current = false;
        await runSync('manual');
      } catch (caught) {
        setPhase('error');
        setError(describeError(caught));
        throw caught instanceof Error ? caught : new Error(describeError(caught));
      } finally {
        selectingRef.current = false;
      }
    },
    [runSync],
  );

  const markAllDirty = useCallback(async () => {
    const current = optionsRef.current;
    await markAllPaymentsDirty(current.data.payments.map((payment) => payment.id));
  }, []);

  /** Применяет облачный снапшот как локальное состояние, не ставя загрузку в очередь. */
  const adoptRemoteSnapshot = useCallback(async (snapshot: WorkspaceSnapshot) => {
    const payments: Payment[] = snapshot.payments.map((payment) => ({
      ...payment,
      ...paymentDefaults(payment),
    }));
    const syncedAt = new Date().toISOString();
    await trackOccurrences(snapshot.occurrenceVersions ?? {}, {});
    await saveRemotePayments(payments.map((payment) => payment.id));
    const meta = await loadSyncMeta();
    await saveSyncMeta({ ...meta, lastSyncedAt: syncedAt });
    optionsRef.current.applyRemote({ payments, paid: snapshot.paid, amounts: snapshot.amounts });
    optionsRef.current = {
      ...optionsRef.current,
      data: { payments, paid: snapshot.paid, amounts: snapshot.amounts },
    };
    setLastSyncedAt(syncedAt);
  }, []);

  const resolveWithMerge = useCallback(async () => {
    if (conflictRef.current?.type !== 'merge-conflict') return;
    updateConflict(null);
    await runSync('manual');
    const activeLink = linkRef.current;
    if (conflictRef.current === null && activeLink !== null &&
      activeLink.userId === optionsRef.current.userId) {
      await saveCloudLink(activeLink);
    }
  }, [runSync, updateConflict]);

  const resolveWithCloud = useCallback(async () => {
    if (conflictRef.current?.type !== 'merge-conflict') return;
    const userId = optionsRef.current.userId;
    const activeLink = linkRef.current;
    if (userId === null || activeLink === null || activeLink.userId !== userId) return;
    setPhase('syncing');
    setError(null);
    try {
      // Сначала pull: при неудачном запросе гостевые записи должны остаться на устройстве.
      const snapshot = await fetchWorkspaceSnapshot(activeLink.workspaceId);
      if (optionsRef.current.userId !== userId) return;
      await clearAllData();
      await resetSyncMeta();
      mismatchLinkRef.current = null;
      await saveCloudLink(activeLink);
      await adoptRemoteSnapshot(snapshot);
      updateConflict(null);
    } catch (caught) {
      setPhase('error');
      setError(describeError(caught));
    } finally {
      setPhase((value) => (value === 'syncing' ? 'idle' : value));
    }
  }, [adoptRemoteSnapshot, updateConflict]);

  const resetAndConnectWorkspace = useCallback(async () => {
    if (conflictRef.current?.type !== 'workspace-mismatch') return;
    const userId = optionsRef.current.userId;
    if (userId === null) return;
    const pending = mismatchLinkRef.current;
    setPhase('syncing');
    setError(null);
    try {
      const info: WorkspaceInfo = pending !== null && pending.userId === userId
        ? pending
        : await ensureWorkspace(userId);
      const link: CloudLink = { ...info, userId };
      // Сначала pull: при неудачном запросе чужой кэш должен остаться на устройстве.
      const snapshot = await fetchWorkspaceSnapshot(link.workspaceId);
      if (optionsRef.current.userId !== userId) return;
      await clearAllData();
      await resetSyncMeta();
      mismatchLinkRef.current = null;
      linkRef.current = link;
      setLink(link);
      await saveCloudLink(link);
      await adoptRemoteSnapshot(snapshot);
      updateConflict(null);
    } catch (caught) {
      setPhase('error');
      setError(describeError(caught));
    } finally {
      setPhase((value) => (value === 'syncing' ? 'idle' : value));
    }
  }, [adoptRemoteSnapshot, updateConflict]);

  const cancelSyncConflict = useCallback(async () => {
    // Сброс связки в памяти не даёт параллельному проходу слить гостевые данные
    // после того, как пользователь отменил действие: иначе снова встанет на тот же конфликт.
    linkRef.current = null;
    setLink(null);
    mismatchLinkRef.current = null;
    updateConflict(null);
    if (!isSupabaseConfigured) return;
    try {
      // Только локальная область: другие устройства остаются в системе, записи целы.
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // Офлайн: слушатель авторизации сам сбросит локальную сессию.
    }
  }, [updateConflict]);

  const status = useMemo<SyncStatus>(() => {
    if (!options.syncEnabled) {
      return 'disabled';
    }
    if (!isSupabaseConfigured || options.userId === null || options.isDemoData) {
      return 'local';
    }
    // Ожидающий конфликт останавливает любую загрузку, так что устройство в облаке простаивает.
    if (conflict !== null) {
      return 'local';
    }
    if (!isOnline) {
      return 'offline';
    }
    if (phase === 'syncing') {
      return 'syncing';
    }
    if (phase === 'error') {
      return 'error';
    }
    return 'synced';
  }, [options.syncEnabled, options.userId, options.isDemoData, isOnline, phase, conflict]);

  const visibleLink = link !== null && link.userId === options.userId ? link : null;

  return useMemo<PaymentSync>(
    () => ({
      status,
      isSyncing: phase === 'syncing',
      workspaceId: visibleLink?.workspaceId ?? null,
      inviteCode: visibleLink?.inviteCode ?? null,
      role: visibleLink?.role ?? null,
      lastSyncedAt,
      error,
      syncConflict: conflict,
      syncNow,
      joinWorkspace,
      markAllDirty,
      resolveWithMerge,
      resolveWithCloud,
      resetAndConnectWorkspace,
      cancelSyncConflict,
    }),
    [
      status, phase, visibleLink, lastSyncedAt, error, conflict, syncNow, joinWorkspace, markAllDirty,
      resolveWithMerge, resolveWithCloud, resetAndConnectWorkspace, cancelSyncConflict,
    ],
  );
}
