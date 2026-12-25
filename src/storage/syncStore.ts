import AsyncStorage from '@react-native-async-storage/async-storage';

import { rekeyOccurrenceKey } from '@/lib/ids';

/** Независимые часы не дают переключателю оплаты перезаписать подтверждённую сумму. */
export type OccurrenceField = 'paid' | 'amount';
export type OccurrenceVersions = Record<string, Partial<Record<OccurrenceField, string>>>;
const OCCURRENCE_FIELDS = ['paid', 'amount'] as const;

/**
 * Метаданные офлайн-первой синхронизации (#7): какие локальные записи ещё нужно
 * отправить, какие удаления должны распространиться и когда было последнее подтягивание.
 */
export interface SyncMeta {
  lastSyncedAt: string | null;
  /** Id платежей с локальными правками, ещё не отправленными. */
  dirty: Record<string, true | string>;
  /** Id платежа → время удаления (надгробия). */
  tombstones: Record<string, string>;
  /** Id платежей, о которых облако знало после последней успешной синхронизации. */
  remote: Record<string, true>;
  /** Блоб периода/оплат/сумм изменился локально. */
  stateDirty: boolean;
  stateUpdatedAt: string | null;
  occurrenceDirty: OccurrenceVersions;
  occurrenceVersions: OccurrenceVersions;
}

const KEY = 'vesper/sync/v1';
const CLOUD_KEY = 'vesper/cloud/v1';

/** Workspace, к которому привязана текущая сессия (кэшируется между запусками). */
export interface CloudLink {
  userId: string;
  workspaceId: string;
  inviteCode: string;
  role: string;
  name: string | null;
}

export const EMPTY_SYNC_META: SyncMeta = {
  lastSyncedAt: null,
  dirty: {},
  tombstones: {},
  remote: {},
  stateDirty: false,
  stateUpdatedAt: null,
  occurrenceDirty: {},
  occurrenceVersions: {},
};

/** Очередная локальная работа, ждущая следующей загрузки. */
export function countPendingChanges(meta: SyncMeta): number {
  return (
    Object.keys(meta.dirty).length +
    Object.keys(meta.tombstones).length +
    Object.keys(meta.occurrenceDirty).length +
    (meta.stateDirty ? 1 : 0)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readVersions(raw: unknown): OccurrenceVersions {
  const result: OccurrenceVersions = {};
  if (!isRecord(raw)) return result;
  for (const [id, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue;
    for (const field of OCCURRENCE_FIELDS) {
      const stamp = value[field];
      if (typeof stamp === 'string' && Number.isFinite(Date.parse(stamp))) {
        (result[id] ??= {})[field] = new Date(stamp).toISOString();
      }
    }
  }
  return result;
}

async function readMeta(): Promise<SyncMeta> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw === null) {
      return EMPTY_SYNC_META;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return EMPTY_SYNC_META;
    }
    const dirty: SyncMeta['dirty'] = {};
    if (isRecord(parsed.dirty)) {
      for (const [key, value] of Object.entries(parsed.dirty)) {
        dirty[key] = typeof value === 'string' ? value : true;
      }
    }
    const tombstones: Record<string, string> = {};
    if (isRecord(parsed.tombstones)) {
      for (const [key, value] of Object.entries(parsed.tombstones)) {
        if (typeof value === 'string') {
          tombstones[key] = value;
        }
      }
    }
    const remote: Record<string, true> = {};
    if (isRecord(parsed.remote)) {
      for (const key of Object.keys(parsed.remote)) {
        remote[key] = true;
      }
    }
    return {
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      dirty,
      tombstones,
      remote,
      stateDirty: parsed.stateDirty === true,
      stateUpdatedAt: typeof parsed.stateUpdatedAt === 'string' ? parsed.stateUpdatedAt : null,
      occurrenceDirty: readVersions(parsed.occurrenceDirty),
      occurrenceVersions: readVersions(parsed.occurrenceVersions),
    };
  } catch {
    return EMPTY_SYNC_META;
  }
}

async function writeMeta(meta: SyncMeta): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(meta));
  } catch {
    // Синхронизация повторит позже; потеря грязной метки лишь отложит отправку.
  }
}

// Сериализуем циклы чтения-изменения-записи, чтобы параллельные метки не теряли обновления.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task, task);
  queue = result.catch(() => undefined);
  return result;
}

export function loadSyncMeta(): Promise<SyncMeta> {
  return enqueue(readMeta);
}

// Повторная правка в ту же миллисекунду всё равно должна получить отдельный токен.
let lastStamp = 0;
function changeStamp(previous?: string | true | null): string {
  const parsed = typeof previous === 'string' ? Date.parse(previous) : 0;
  lastStamp = Math.max(Date.now(), lastStamp + 1, (Number.isFinite(parsed) ? parsed : 0) + 1);
  return new Date(lastStamp).toISOString();
}

export function markPaymentDirty(id: string): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    await writeMeta({ ...meta, dirty: { ...meta.dirty, [id]: changeStamp(meta.dirty[id]) } });
  });
}

export function markPaymentDeleted(id: string): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    const dirty = { ...meta.dirty };
    delete dirty[id];
    await writeMeta({
      ...meta,
      dirty,
      tombstones: { ...meta.tombstones, [id]: changeStamp(meta.tombstones[id]) },
    });
  });
}

export function markStateDirty(): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    await writeMeta({ ...meta, stateDirty: true, stateUpdatedAt: changeStamp(meta.stateUpdatedAt) });
  });
}

export function markOccurrenceDirty(id: string, field: OccurrenceField): Promise<void> {
  return markOccurrencesDirty(field === 'paid' ? [id] : [], field === 'amount' ? [id] : []);
}

export function markOccurrencesDirty(paidIds: readonly string[], amountIds: readonly string[]): Promise<void> {
  if (paidIds.length === 0 && amountIds.length === 0) return Promise.resolve();
  return enqueue(async () => {
    const meta = await readMeta();
    const dirty = { ...meta.occurrenceDirty };
    const versions = { ...meta.occurrenceVersions };
    for (const [field, ids] of [['paid', paidIds], ['amount', amountIds]] as const) {
      for (const id of ids) {
        const stamp = changeStamp(versions[id]?.[field]);
        dirty[id] = { ...dirty[id], [field]: stamp };
        versions[id] = { ...versions[id], [field]: stamp };
      }
    }
    await writeMeta({ ...meta, occurrenceDirty: dirty, occurrenceVersions: versions,
      stateDirty: true, stateUpdatedAt: changeStamp(meta.stateUpdatedAt) });
  });
}

/** Наблюдать за облачными часами и восстанавливать только отдельно опознанные старые правки. */
export function trackOccurrences(remote: OccurrenceVersions, recovered: OccurrenceVersions): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    const versions = { ...meta.occurrenceVersions };
    const dirty = { ...meta.occurrenceDirty };
    for (const [id, fields] of Object.entries(recovered)) {
      dirty[id] = { ...fields, ...dirty[id] };
    }
    for (const source of [remote, recovered]) {
      for (const [id, fields] of Object.entries(source)) {
        for (const field of OCCURRENCE_FIELDS) {
          const stamp = fields[field];
          if (stamp && Date.parse(stamp) > Date.parse(versions[id]?.[field] ?? '1970-01-01')) {
            versions[id] = { ...versions[id], [field]: stamp };
          }
        }
      }
    }
    await writeMeta({ ...meta, occurrenceDirty: dirty, occurrenceVersions: versions });
  });
}

/** Поставить атомарно импорт-замену, включая удаления известных облачных строк. */
export function markPaymentsReplaced(previousIds: readonly string[], importedIds: readonly string[]): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    const imported = new Set(importedIds);
    const dirty = { ...meta.dirty };
    const tombstones = { ...meta.tombstones };
    for (const id of new Set([...previousIds, ...Object.keys(meta.remote), ...Object.keys(dirty)])) {
      if (!imported.has(id)) {
        delete dirty[id];
        tombstones[id] = changeStamp(tombstones[id]);
      }
    }
    for (const id of imported) {
      delete tombstones[id];
      dirty[id] = changeStamp(dirty[id]);
    }
    const occurrenceDirty = Object.fromEntries(Object.entries(meta.occurrenceDirty)
      .filter(([id]) => imported.has(id.slice(0, id.lastIndexOf('@')))));
    await writeMeta({ ...meta, dirty, tombstones, occurrenceDirty });
  });
}

export function markAllPaymentsDirty(ids: readonly string[]): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    const dirty = { ...meta.dirty };
    for (const id of ids) {
      dirty[id] = changeStamp(meta.dirty[id]);
    }
    await writeMeta({ ...meta, dirty });
  });
}

/**
 * Переписывает каждый ключ в очереди после замены старых slug-id на uuid.
 * Грязные метки, надгробия и набор «облако знает эту строку» адресуют id
 * платежей; оставленный на старом id элемент не отправил бы ничего (а
 * надгробие упало бы с 22P02), пока запись с новым ключом так и осталась бы неотправленной.
 */
export function rekeySyncEntries(remap: ReadonlyMap<string, string>): Promise<void> {
  if (remap.size === 0) {
    return Promise.resolve();
  }
  return enqueue(async () => {
    const meta = await readMeta();

    const dirty: SyncMeta['dirty'] = {};
    let changed = false;
    for (const [id, stamp] of Object.entries(meta.dirty)) {
      const next = remap.get(id) ?? id;
      changed = changed || next !== id;
      const previous = dirty[next];
      dirty[next] = typeof previous === 'string' && (stamp === true || previous > stamp)
        ? previous : stamp;
    }

    const tombstones: Record<string, string> = {};
    for (const [id, at] of Object.entries(meta.tombstones)) {
      const next = remap.get(id) ?? id;
      changed = changed || next !== id;
      // При совпадении ключей оставляем самое новое удаление.
      const previous = tombstones[next];
      tombstones[next] = previous === undefined || at > previous ? at : previous;
    }

    const remote: Record<string, true> = {};
    for (const id of Object.keys(meta.remote)) {
      const next = remap.get(id) ?? id;
      changed = changed || next !== id;
      remote[next] = true;
    }

    const rekeyVersions = (source: OccurrenceVersions): OccurrenceVersions => {
      const next: OccurrenceVersions = {};
      for (const [id, fields] of Object.entries(source)) {
        const key = rekeyOccurrenceKey(id, remap);
        changed = changed || key !== id;
        for (const field of OCCURRENCE_FIELDS) {
          const stamp = fields[field];
          if (stamp && (!next[key]?.[field] || stamp > next[key]![field]!)) {
            (next[key] ??= {})[field] = stamp;
          }
        }
      }
      return next;
    };
    const occurrenceDirty = rekeyVersions(meta.occurrenceDirty);
    const occurrenceVersions = rekeyVersions(meta.occurrenceVersions);
    if (!changed) {
      return;
    }
    await writeMeta({ ...meta, dirty, tombstones, remote, occurrenceDirty, occurrenceVersions });
  });
}

export function saveSyncMeta(meta: SyncMeta): Promise<void> {
  return enqueue(() => writeMeta(meta));
}

export function resetSyncMeta(): Promise<void> {
  return enqueue(() => writeMeta(EMPTY_SYNC_META));
}

/**
 * Очищает записи, которые только что загрузила отправка. Метки, поставленные
 * пока запрос был в пути, выживают, включая повторные правки того же id:
 * токены должны совпасть.
 */
export function applyPushResult(snapshot: SyncMeta, at: string): Promise<SyncMeta> {
  return enqueue(async () => {
    const current = await readMeta();

    const dirty = { ...current.dirty };
    for (const id of Object.keys(snapshot.dirty)) {
      if (current.dirty[id] === snapshot.dirty[id]) delete dirty[id];
    }

    const tombstones = { ...current.tombstones };
    for (const id of Object.keys(snapshot.tombstones)) {
      if (current.tombstones[id] === snapshot.tombstones[id]) delete tombstones[id];
    }

    const stateDirty =
      current.stateUpdatedAt === snapshot.stateUpdatedAt ? false : current.stateDirty;

    const occurrenceDirty = { ...current.occurrenceDirty };
    for (const [id, fields] of Object.entries(snapshot.occurrenceDirty)) {
      const pending = { ...occurrenceDirty[id] };
      for (const field of OCCURRENCE_FIELDS) {
        if (pending[field] === fields[field]) delete pending[field];
      }
      if (Object.keys(pending).length) occurrenceDirty[id] = pending;
      else delete occurrenceDirty[id];
    }
    const next: SyncMeta = { ...current, lastSyncedAt: at, dirty, tombstones,
      stateDirty: stateDirty || Object.keys(occurrenceDirty).length > 0, occurrenceDirty };
    await writeMeta(next);
    return next;
  });
}

export function loadCloudLink(userId?: string): Promise<CloudLink | null> {
  return enqueue(async () => {
    try {
      const raw = (userId ? await AsyncStorage.getItem(`${CLOUD_KEY}/${userId}`) : null)
        ?? await AsyncStorage.getItem(CLOUD_KEY);
      if (raw === null) {
        return null;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed)) {
        return null;
      }
      if (
        typeof parsed.userId !== 'string' ||
        (userId !== undefined && parsed.userId !== userId) ||
        typeof parsed.workspaceId !== 'string' ||
        typeof parsed.inviteCode !== 'string'
      ) {
        return null;
      }
      return {
        userId: parsed.userId,
        workspaceId: parsed.workspaceId,
        inviteCode: parsed.inviteCode,
        role: typeof parsed.role === 'string' ? parsed.role : 'member',
        name: typeof parsed.name === 'string' ? parsed.name : null,
      };
    } catch {
      return null;
    }
  });
}

export function saveCloudLink(link: CloudLink): Promise<void> {
  return enqueue(async () => {
    try {
      await AsyncStorage.setItem(`${CLOUD_KEY}/${link.userId}`, JSON.stringify(link));
      await AsyncStorage.setItem(CLOUD_KEY, JSON.stringify(link));
    } catch {
      // Потерянный кэш стоит лишь одной лишней проверки членства при следующем запуске.
    }
  });
}

export function clearCloudLink(userId?: string): Promise<void> {
  return enqueue(async () => {
    try {
      if (userId) await AsyncStorage.removeItem(`${CLOUD_KEY}/${userId}`);
      await AsyncStorage.removeItem(CLOUD_KEY);
    } catch {
      // Работы нет: кэш сверяется с вошедшим пользователем.
    }
  });
}

/** Заменяет набор id платежей, о которых прямо сейчас известно, что они есть в облаке. */
export function saveRemotePayments(ids: readonly string[]): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    const remote: Record<string, true> = {};
    for (const id of ids) {
      remote[id] = true;
    }
    await writeMeta({ ...meta, remote });
  });
}
