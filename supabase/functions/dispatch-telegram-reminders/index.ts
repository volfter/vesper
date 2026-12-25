/**
 * Точка входа cron: доставляет напоминания Telegram для всех привязанных аккаунтов.
 *
 * Запускается `pg_cron` через `pg_net` каждые 10 минут (см. TELEGRAM_SETUP.md).
 * Вызывающий проходит аутентификацию секретом `cron_key` в `apikey`, поэтому
 * `verify_jwt` для этой функции выключен, а единственная защита — `auth:
 * 'secret:cron_key'`: голый режим `'secret'` принимает только ключ проекта
 * с именем `default`, с которым отдельный cron-ключ никогда не совпадёт.
 * `sent_reminder_logs` не даёт повторному запуску отправить напоминание дважды,
 * а `unique` ключ там — последний рубеж.
 */

import { withSupabase } from 'npm:@supabase/server@1';

import { formatReminderMessage } from '../_shared/messages.ts';
import {
  planReminders,
  shiftISO,
  zonedTodayISO,
  type ReminderPayment,
} from '../_shared/schedule.ts';
import { isChatUnreachable, sendTelegramMessage } from '../_shared/telegram.ts';

const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
/** Пропущенный запуск ещё может доставить свои напоминания; более старые отбрасываются. */
const GRACE_MS = 2 * 60 * 60 * 1000;
const LOG_RETENTION_DAYS = 120;
const MAX_CHANNELS = 200;

interface ChannelRow {
  user_id: string;
  telegram_chat_id: number | string | null;
  timezone: string;
  global_reminders_enabled: boolean;
  global_reminder_time: string;
  global_days_before: number;
}

interface PaymentRow {
  id: string;
  workspace_id: string;
  kind: 'expense' | 'income';
  title: string;
  amount: number | string | null;
  currency: string;
  variance: number | string | null;
  is_approximate: boolean;
  schedule_type: 'once' | 'interval' | 'monthly_date';
  interval_value: number;
  interval_unit: 'day' | 'week' | 'month' | 'year';
  day_of_month: number | null;
  start_date: string;
  end_date: string | null;
  remind_enabled: boolean;
  remind_on_date: boolean;
  remind_days_before: number | null;
  remind_time: string | null;
  remind_at: string | null;
}

interface SentLogRow {
  user_id: string;
  payment_id: string;
  due_date: string;
  trigger_key: string;
}

interface Channel {
  userId: string;
  chatId: number;
  timezone: string;
  remindersEnabled: boolean;
  reminderTime: string;
  daysBefore: number;
}

function toNumber(value: number | string | null | undefined): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toChannel(row: ChannelRow): Channel | null {
  const chatId = toNumber(row.telegram_chat_id);
  if (chatId === null) {
    return null;
  }
  return {
    userId: row.user_id,
    chatId,
    timezone: row.timezone,
    remindersEnabled: row.global_reminders_enabled === true,
    reminderTime: row.global_reminder_time,
    daysBefore: toNumber(row.global_days_before) ?? 3,
  };
}

function toReminderPayment(row: PaymentRow): ReminderPayment {
  return {
    id: row.id,
    kind: row.kind === 'income' ? 'income' : 'expense',
    scheduleType: row.schedule_type,
    intervalValue: toNumber(row.interval_value) ?? 1,
    intervalUnit: row.interval_unit,
    dayOfMonth: toNumber(row.day_of_month),
    startDate: row.start_date,
    endDate: row.end_date,
    remindEnabled: row.remind_enabled === true,
    remindOnDate: row.remind_on_date === true,
    remindDaysBefore: toNumber(row.remind_days_before),
    remindTime: row.remind_time,
    remindAt: row.remind_at,
  };
}

function utcToday(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export default {
  fetch: withSupabase({ auth: 'secret:cron_key' }, async (request, ctx) => {
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }
    if (BOT_TOKEN === '') {
      return Response.json({ error: 'TELEGRAM_BOT_TOKEN is not set' }, { status: 500 });
    }
    const now = Date.now();
    const db = ctx.supabaseAdmin;

    const { data: channelRows, error: channelError } = await db
      .from('user_notification_channels')
      .select(
        'user_id, telegram_chat_id, timezone, global_reminders_enabled, global_reminder_time, global_days_before',
      )
      .not('telegram_chat_id', 'is', null)
      .limit(MAX_CHANNELS);
    if (channelError !== null) {
      return Response.json({ error: channelError.message }, { status: 500 });
    }
    const channels = ((channelRows ?? []) as ChannelRow[])
      .map(toChannel)
      .filter((channel): channel is Channel => channel !== null);
    if (channels.length === 0) {
      return Response.json({ channels: 0, sent: 0, failed: 0 });
    }

    const userIds = [...new Set(channels.map((channel) => channel.userId))];
    const { data: memberRows, error: memberError } = await db
      .from('workspace_members')
      .select('user_id, workspace_id')
      .in('user_id', userIds);
    if (memberError !== null) {
      return Response.json({ error: memberError.message }, { status: 500 });
    }
    const workspacesByUser = new Map<string, Set<string>>();
    for (const row of (memberRows ?? []) as { user_id: string; workspace_id: string }[]) {
      const set = workspacesByUser.get(row.user_id) ?? new Set<string>();
      set.add(row.workspace_id);
      workspacesByUser.set(row.user_id, set);
    }
    const workspaceIds = [...new Set(
      [...workspacesByUser.values()].flatMap((set) => [...set]),
    )];
    if (workspaceIds.length === 0) {
      return Response.json({ channels: channels.length, sent: 0, failed: 0 });
    }

    // Кандидаты лежат в `[user today − 1, user today + lead + 2]`; неделя
    // запаса с обеих сторон держит запросы оплат/логов ограниченными и безопасными.
    const windowStart = shiftISO(utcToday(now), -7);
    const [paymentsResult, paidResult, logsResult] = await Promise.all([
      db
        .from('payments')
        .select(
          'id, workspace_id, kind, title, amount, currency, variance, is_approximate, ' +
          'schedule_type, interval_value, interval_unit, day_of_month, start_date, end_date, ' +
          'remind_enabled, remind_on_date, remind_days_before, remind_time, remind_at',
        )
        .in('workspace_id', workspaceIds)
        .eq('is_active', true)
        .is('deleted_at', null),
      db
        .from('payment_occurrences')
        .select('payment_id, due_date')
        .in('workspace_id', workspaceIds)
        .eq('is_paid', true)
        .gte('due_date', windowStart),
      db
        .from('sent_reminder_logs')
        .select('user_id, payment_id, due_date, trigger_key')
        .in('user_id', userIds)
        .gte('due_date', windowStart),
    ]);
    const failure = paymentsResult.error ?? paidResult.error ?? logsResult.error;
    if (failure !== null) {
      return Response.json({ error: failure.message }, { status: 500 });
    }

    const paymentRows = (paymentsResult.data ?? []) as PaymentRow[];
    const paymentById = new Map(paymentRows.map((row) => [row.id, row]));
    const paidKeys = new Set(
      ((paidResult.data ?? []) as { payment_id: string; due_date: string }[])
        .map((row) => `${row.payment_id}@${row.due_date.slice(0, 10)}`),
    );
    const sentKeys = new Set(
      ((logsResult.data ?? []) as SentLogRow[])
        .map((row) => `${row.user_id}|${row.payment_id}|${row.due_date}|${row.trigger_key}`),
    );

    let sent = 0;
    let failed = 0;
    let unlinked = 0;

    for (const channel of channels) {
      const workspaces = workspacesByUser.get(channel.userId);
      if (workspaces === undefined) {
        continue;
      }
      const payments = paymentRows
        .filter((row) => workspaces.has(row.workspace_id))
        .map(toReminderPayment);
      const today = zonedTodayISO(now, channel.timezone);
      const candidates = planReminders(payments, {
        now,
        graceMs: GRACE_MS,
        channel: {
          timezone: channel.timezone,
          globalRemindersEnabled: channel.remindersEnabled,
          globalReminderTime: channel.reminderTime,
          globalDaysBefore: channel.daysBefore,
        },
        isPaid: (paymentId, dueDate) => paidKeys.has(`${paymentId}@${dueDate}`),
        wasSent: (paymentId, dueDate, triggerKey) =>
          sentKeys.has(`${channel.userId}|${paymentId}|${dueDate}|${triggerKey}`),
      });

      let chatIsGone = false;
      for (const candidate of candidates) {
        if (chatIsGone) {
          break;
        }
        const row = paymentById.get(candidate.paymentId);
        if (row === undefined) {
          continue;
        }
        const text = formatReminderMessage({
          kind: row.kind === 'income' ? 'income' : 'expense',
          title: row.title,
          amount: toNumber(row.amount),
          currency: row.currency,
          variance: toNumber(row.variance),
          isApproximate: row.is_approximate === true,
          dueDate: candidate.dueDate,
          today,
        });
        const result = await sendTelegramMessage(BOT_TOKEN, channel.chatId, text);
        if (!result.ok) {
          failed += 1;
          if (isChatUnreachable(result)) {
            // Пользователь заблокировал бота или удалил чат: если оставить строку,
            // каждый запуск будет снова падать, поэтому привязка удаляется.
            chatIsGone = true;
            unlinked += 1;
            await db
              .from('user_notification_channels')
              .update({ telegram_chat_id: null, telegram_username: null })
              .eq('user_id', channel.userId);
          }
          continue;
        }
        sent += 1;
        sentKeys.add(`${channel.userId}|${candidate.paymentId}|${candidate.dueDate}|${candidate.triggerKey}`);
        const { error: logError } = await db.from('sent_reminder_logs').insert({
          user_id: channel.userId,
          payment_id: candidate.paymentId,
          due_date: candidate.dueDate,
          trigger_key: candidate.triggerKey,
        });
        // 23505 значит, что параллельный запуск выиграл гонку: напоминание всё равно логируется.
        if (logError !== null && logError.code !== '23505') {
          console.error('reminder log insert failed', logError.message);
        }
      }
    }

    // Уборка: охране нужен только недавний прошлый период.
    const retention = new Date(now - LOG_RETENTION_DAYS * 86_400_000).toISOString();
    await db.from('sent_reminder_logs').delete().lt('sent_at', retention);

    return Response.json({
      channels: channels.length,
      payments: paymentRows.length,
      sent,
      failed,
      unlinked,
    });
  }),
};
