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
} from '@/lib/cloudApi';
import { buildPaymentRow } from '@/lib/cloudModel';
import { assertWorkspaceBinding, mergeRemote, type CloudData } from '@/lib/cloudMerge';
import { describeError } from '@/lib/errors';
import { rekeyPaymentIds } from '@/lib/ids';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  applyPushResult,
  loadCloudLink,
  loadSyncMeta,
  markAllPaymentsDirty,
  rekeySyncEntries,
  saveCloudLink,
  saveRemotePayments,
  trackOccurrences,
  type CloudLink,
} from '@/storage/syncStore';
import type { Payment } from '@/types';
import { isUUID } from '@/utils/uuid';

export type SyncStatus = 'local' | 'disabled' | 'offline' | 'syncing' | 'synced' | 'error';

/** Snapshot the provider adopts after a pull. */
export interface SyncSnapshot {
  payments: Payment[];
  paid: CloudData['paid'];
  amounts: CloudData['amounts'];
}

export interface PaymentSyncOptions {
  userId: string | null;
  syncEnabled: boolean;
  isHydrated: boolean;
  /** Demo data never leaves the device until the user explicitly migrates it. */
  isDemoData: boolean;
  data: CloudData;
  applyRemote: (next: SyncSnapshot) => void;
  /**
   * Re-stamps local records with the cloud workspace id (and re-keys legacy
   * ids to uuid). Returns the stamped data so the caller can merge against it
   * without waiting for a React commit, or `null` when nothing changed.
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
  syncNow: () => void;
  joinWorkspace: (code: string) => Promise<void>;
  markAllDirty: () => Promise<void>;
}

type SyncReason = 'manual' | 'push';

const PUSH_DEBOUNCE_MS = 600;
const PULL_DEBOUNCE_MS = 700;

/**
 * Local-first sync engine.
 *
 * Every mutation already lands in AsyncStorage immediately; this hook only
 * moves the pending-change queue to Supabase in the background and folds
 * partner edits back into the local cache. It never blocks the UI.
 */
export function usePaymentSync(options: PaymentSyncOptions): PaymentSync {
  const [link, setLink] = useState<CloudLink | null>(null);
  const [phase, setPhase] = useState<'idle' | 'syncing' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isOnline, setOnline] = useState(true);

  const optionsRef = useRef(options);
  const linkRef = useRef<CloudLink | null>(null);
  const runningRef = useRef(false);
  const rerunRef = useRef(false);
  const onlineRef = useRef(true);
  const pullTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectionVersionRef = useRef(0);
  const selectingRef = useRef(false);

  useEffect(() => {
    if (optionsRef.current.userId !== options.userId || optionsRef.current.syncEnabled !== options.syncEnabled) {
      selectionVersionRef.current += 1;
      linkRef.current = null;
    }
    optionsRef.current = options;
  }, [options]);

  /** One pass: ensure workspace → pull → merge → push the pending queue. */
  const performSync = useCallback(async (reason: SyncReason) => {
    const current = optionsRef.current;
    const userId = current.userId;
    const selectionVersion = selectionVersionRef.current;
    if (selectingRef.current || !onlineRef.current) return;
    const sessionIsCurrent = () => optionsRef.current.userId === userId &&
      optionsRef.current.syncEnabled && selectionVersionRef.current === selectionVersion;
    if (!isSupabaseConfigured || userId === null || !current.syncEnabled || !current.isHydrated) {
      return;
    }
    if (reason === 'push') {
      const pending = await loadSyncMeta();
      const count =
        Object.keys(pending.dirty).length +
        Object.keys(pending.tombstones).length +
        (pending.stateDirty ? 1 : 0) + Object.keys(pending.occurrenceDirty).length;
      if (count === 0) {
        return;
      }
    }

    setPhase('syncing');
    setError(null);

    if (!sessionIsCurrent()) return;
    let activeLink = linkRef.current;
    if (activeLink === null || activeLink.userId !== userId) {
      // Resolve after identity is known; an early guest render must not discard
      // a shared workspace selection or race an owner-workspace bootstrap.
      const cached = await loadCloudLink(userId);
      if (!sessionIsCurrent()) return;
      const cachedBudgets = [...new Set(optionsRef.current.data.payments
        .map((payment) => payment.workspaceId).filter(isUUID))];
      if (!cached && cachedBudgets.length > 1) {
        throw new Error('The cache contains multiple workspaces. Select a workspace explicitly.');
      }
      const preferred = cached?.workspaceId ?? cachedBudgets[0];
      const info = await ensureWorkspace(userId, preferred);
      if (!sessionIsCurrent()) return;
      if (preferred && info.workspaceId !== preferred) {
        throw new Error('The selected workspace could not be restored.');
      }
      assertWorkspaceBinding(optionsRef.current.data.payments, info.workspaceId);
      activeLink = { ...info, userId };
      linkRef.current = activeLink;
      setLink(activeLink);
      await saveCloudLink(activeLink);
    }

    if (!sessionIsCurrent() || activeLink === null) return;
    if (optionsRef.current.isDemoData) {
      // Restore the selection for explicit migration, without syncing demo data.
      setPhase('idle');
      return;
    }
    const workspaceId = activeLink.workspaceId;
    const isCurrent = () => sessionIsCurrent() && !optionsRef.current.isDemoData &&
      linkRef.current === activeLink;
    const remote = await fetchWorkspaceSnapshot(workspaceId);
    if (!isCurrent()) return;

    // Capture after the network wait: edits made during the pull must win.
    const source = optionsRef.current.data;
    assertWorkspaceBinding(source.payments, workspaceId);
    let localData = optionsRef.current.bindWorkspace(workspaceId, userId) ?? source;
    const sourceChanged = () => {
      const latest = optionsRef.current.data;
      return latest.payments !== source.payments || latest.paid !== source.paid ||
        latest.amounts !== source.amounts;
    };

    // Before uploading: a single non-uuid id (a legacy demo slug
    // or an old JSON export) makes Postgres reject the whole batch with
    // `22P02 invalid input syntax for type uuid`. Re-keying runs before the
    // merge, so the queue entries that still address the old slug are rewritten
    // as well instead of being dropped as "unknown id".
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
    const byId = new Map(merged.payments.map((payment) => [payment.id, payment]));

    const paymentRows = Object.keys(pushMeta.dirty)
      .map((id) => byId.get(id))
      .filter((payment): payment is Payment => payment !== undefined)
      .map((payment) => buildPaymentRow(payment, workspaceId, userId));
    await pushPayments(paymentRows);
    if (!isCurrent()) return;
    // Legacy tombstones cannot address a cloud row: the ids were never valid
    // uuids, so sending them would fail the same way. `applyPushResult` below
    // still drops them from the queue.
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
    // Read back server conflict winners, including changes committed after our pull.
    if (hasOccurrenceChanges) rerunRef.current = true;
    setPhase('idle');
  }, []);

  const runSync = useCallback(
    async (reason: SyncReason) => {
      if (runningRef.current) {
        // A change arrived mid-flight: run one more pass afterwards.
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

  // Cached link + last sync time + connectivity.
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

  // Startup and sign-in: pull the workspace, then push whatever is queued.
  useEffect(() => {
    if (!options.isHydrated || options.userId === null || !options.syncEnabled) {
      return;
    }
    void Promise.resolve().then(() => runSync('manual'));
  }, [options.isHydrated, options.userId, options.syncEnabled, runSync]);

  // Any local edit schedules a background push (the UI already updated).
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

  // Partner edits arrive through Postgres Changes.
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

  // Coming back to the foreground is the cheapest moment to catch up.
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
        throw new Error('Сначала войдите в аккаунт');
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
        // Joining by code is an explicit transfer; automatic sign-in never is.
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

  const status = useMemo<SyncStatus>(() => {
    if (!options.syncEnabled) {
      return 'disabled';
    }
    if (!isSupabaseConfigured || options.userId === null || options.isDemoData) {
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
  }, [options.syncEnabled, options.userId, options.isDemoData, isOnline, phase]);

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
      syncNow,
      joinWorkspace,
      markAllDirty,
    }),
    [status, phase, visibleLink, lastSyncedAt, error, syncNow, joinWorkspace, markAllDirty],
  );
}
