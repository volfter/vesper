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
 * A blocked sync that needs an explicit user decision (#71). Nothing is
 * uploaded, merged or cleared while a conflict is active.
 */
export interface MergeConflict {
  type: 'merge-conflict';
  localCount: number;
  remoteCount: number;
}

/** The local cache belongs to a workspace this account cannot attach to. */
export interface WorkspaceMismatchConflict {
  type: 'workspace-mismatch';
  dirtyCount: number;
  hasUnsyncedChanges: boolean;
  lastSyncedAt: string | null;
}

export type SyncConflict = MergeConflict | WorkspaceMismatchConflict;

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
  /** Set while sync waits for the user to resolve a conflict (#71). */
  syncConflict: SyncConflict | null;
  syncNow: () => void;
  joinWorkspace: (code: string) => Promise<void>;
  markAllDirty: () => Promise<void>;
  /** merge-conflict: adopt local guest records into the cloud workspace. */
  resolveWithMerge: () => Promise<void>;
  /** merge-conflict: drop local guest records and use the cloud snapshot. */
  resolveWithCloud: () => Promise<void>;
  /** workspace-mismatch: wipe the foreign cache and connect to this account. */
  resetAndConnectWorkspace: () => Promise<void>;
  /** Dismiss the conflict and return the device to guest mode, keeping data. */
  cancelSyncConflict: () => Promise<void>;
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
  /** Workspace resolved for the signed-in account while a mismatch is pending. */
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

  /** Pauses sync and reports that the cache belongs to a foreign workspace. */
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

  /** One pass: ensure workspace → pull → merge → push the pending queue. */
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
    // A link kept in memory either belongs to a finished pass or to a conflict
    // the user is resolving right now, so only a fresh account selection has
    // to be checked against guest records below.
    let linkRestored = activeLink !== null && activeLink.userId === userId;
    let pendingLink: CloudLink | null = null;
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
      let info: WorkspaceInfo;
      if (preferred) {
        try {
          info = await ensureWorkspace(userId, preferred);
        } catch (caught) {
          // The cached budget of another account is not a dead end: resolve
          // this account's own workspace and report the mismatch below.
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
        // Automatic sign-in never rebinds another workspace's cache.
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
      // Restore the selection for explicit migration, without syncing demo data.
      if (pendingLink !== null) await saveCloudLink(pendingLink);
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
    if (isForeignWorkspaceCache(source.payments, workspaceId)) {
      await pauseForWorkspaceMismatch({ ...activeLink, userId });
      return;
    }
    const guestCount = source.payments.filter((payment) => !isUUID(payment.workspaceId)).length;
    if (!linkRestored && guestCount > 0 && remote.payments.length > 0) {
      // Never union guest records with a non-empty cloud budget behind the
      // user's back: let the UI ask whether to merge or adopt the cloud.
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
    // Keep our own view in step before React commits: a follow-up pass (server
    // occurrence winners) must merge against the data we just adopted.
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
  }, [pauseForWorkspaceMismatch, updateConflict]);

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

  /** Applies a cloud snapshot as the local state without queueing uploads. */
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
      // Pull first: a failed fetch must keep the guest records on the device.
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
      // Pull first: a failed fetch must keep the foreign cache on the device.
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
    // Clearing the in-memory link keeps a racing pass from merging guest data
    // after the user backed out: it would pause on the same conflict again.
    linkRef.current = null;
    setLink(null);
    mismatchLinkRef.current = null;
    updateConflict(null);
    if (!isSupabaseConfigured) return;
    try {
      // Local scope only: other devices stay signed in, records stay intact.
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // Offline: the auth listener still drops the local session on its own.
    }
  }, [updateConflict]);

  const status = useMemo<SyncStatus>(() => {
    if (!options.syncEnabled) {
      return 'disabled';
    }
    if (!isSupabaseConfigured || options.userId === null || options.isDemoData) {
      return 'local';
    }
    // A pending conflict pauses every upload, so the device is cloud-idle.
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
