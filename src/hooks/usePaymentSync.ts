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
import { mergeRemote, type CloudData } from '@/lib/cloudMerge';
import { describeError } from '@/lib/errors';
import { rekeyPaymentIds } from '@/lib/ids';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  applyPushResult,
  loadCloudLink,
  loadSyncMeta,
  markAllPaymentsDirty,
  saveCloudLink,
  saveRemotePayments,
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
  bindWorkspace: (workspaceId: string, userId: string) => CloudData | null;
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
  const pullTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  /** One pass: ensure workspace → pull → merge → push the pending queue. */
  const performSync = useCallback(async (reason: SyncReason) => {
    const current = optionsRef.current;
    const userId = current.userId;
    if (!isSupabaseConfigured || userId === null || !current.syncEnabled || !current.isHydrated) {
      return;
    }
    if (current.isDemoData) {
      // Demo records are local fixtures, not user data: never uploaded.
      return;
    }

    if (reason === 'push') {
      const pending = await loadSyncMeta();
      const count =
        Object.keys(pending.dirty).length +
        Object.keys(pending.tombstones).length +
        (pending.stateDirty ? 1 : 0);
      if (count === 0) {
        return;
      }
    }

    setPhase('syncing');
    setError(null);

    let activeLink = linkRef.current;
    let localData = current.data;
    if (activeLink === null || activeLink.userId !== userId) {
      const info = await ensureWorkspace(userId);
      activeLink = { ...info, userId };
      linkRef.current = activeLink;
      setLink(activeLink);
      await saveCloudLink(activeLink);
      // Local records of a guest belong to this personal workspace now.
      const bound = current.bindWorkspace(activeLink.workspaceId, userId);
      if (bound !== null) {
        localData = bound;
      }
    }

    const workspaceId = activeLink.workspaceId;
    const remote = await fetchWorkspaceSnapshot(workspaceId);
    const metaBefore = await loadSyncMeta();
    let merged = mergeRemote(localData, remote, metaBefore);

    // Last stop before the network: a single non-uuid id (a legacy demo slug
    // or an old JSON export) makes Postgres reject the whole batch with
    // `22P02 invalid input syntax for type uuid`. Re-keyed records are adopted
    // locally as well, so occurrence keys stay consistent everywhere.
    const rekeyed = rekeyPaymentIds(merged.payments, merged.paid, merged.amounts);
    if (rekeyed.changed) {
      merged = {
        ...merged,
        payments: rekeyed.payments,
        paid: rekeyed.paid,
        amounts: rekeyed.amounts,
      };
      await markAllPaymentsDirty(rekeyed.payments.map((payment) => payment.id));
    }
    optionsRef.current.applyRemote(merged);

    if (merged.forceUpload.length > 0) {
      await markAllPaymentsDirty(merged.forceUpload);
    }

    const pushMeta = await loadSyncMeta();
    const byId = new Map(merged.payments.map((payment) => [payment.id, payment]));

    const paymentRows = Object.keys(pushMeta.dirty)
      .map((id) => byId.get(id))
      .filter((payment): payment is Payment => payment !== undefined)
      .map((payment) => buildPaymentRow(payment, workspaceId, userId));
    await pushPayments(paymentRows);
    // Legacy tombstones cannot address a cloud row: the ids were never valid
    // uuids, so sending them would fail the same way. `applyPushResult` below
    // still drops them from the queue.
    const tombstoneIds = Object.keys(pushMeta.tombstones).filter((id) => isUUID(id));
    await softDeletePayments(tombstoneIds, workspaceId);

    if (pushMeta.stateDirty) {
      // Occurrence rows the cloud still has but the user reset locally must be
      // re-sent with empty values, otherwise the reset never leaves the device.
      const cleared = remote.occurrenceIds.filter(
        (localId) => merged.paid[localId] === undefined && merged.amounts[localId] === undefined,
      );
      await pushOccurrences(merged.paid, merged.amounts, byId, workspaceId, cleared);
    }

    const finished = await applyPushResult(pushMeta, new Date().toISOString());
    await saveRemotePayments(merged.payments.map((payment) => payment.id));
    setLastSyncedAt(finished.lastSyncedAt);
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
          await performSync(nextReason);
          if (!rerunRef.current) {
            break;
          }
          nextReason = 'push';
        }
      } catch (caught) {
        setPhase('error');
        setError(describeError(caught));
      } finally {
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
    void Promise.all([loadCloudLink(), loadSyncMeta()]).then(([stored, meta]) => {
      if (cancelled) {
        return;
      }
      setLastSyncedAt(meta.lastSyncedAt);
      if (stored !== null) {
        linkRef.current = stored;
        setLink(stored);
      }
    });

    const unsubscribe = NetInfo.addEventListener((state) => {
      setOnline(state.isConnected !== false);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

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
      setPhase('syncing');
      setError(null);
      try {
        const info = await joinWorkspaceByCode(code);
        const nextLink: CloudLink = { ...info, userId: current.userId };
        linkRef.current = nextLink;
        setLink(nextLink);
        await saveCloudLink(nextLink);
        current.bindWorkspace(nextLink.workspaceId, current.userId);
        await runSync('manual');
      } catch (caught) {
        setPhase('error');
        setError(describeError(caught));
        throw caught instanceof Error ? caught : new Error(describeError(caught));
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
