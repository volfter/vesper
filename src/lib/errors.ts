import { isSupabaseConfigured } from '@/lib/supabase';
import { MIN_PASSWORD_LENGTH } from '@/utils/password';

function rawMessage(error: unknown): string {
  if (typeof error === 'string') {
    return error;
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === 'string') {
      return message;
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'Неизвестная ошибка';
}

export function errorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

/**
 * Возвращает имя колонки, на которую ругается ошибка PostgREST/Postgres
 * (`PGRST204`, `42703`). Необязательные колонки пишутся по возможности:
 * устаревший кэш схемы не должен клинить очередь синхронизации, поэтому
 * вызывающий убирает колонку и повторяет.
 */
export function missingColumnName(error: unknown): string | null {
  const message = rawMessage(error);
  const match =
    /Could not find the '([^']+)' column/i.exec(message) ??
    /column "([^"]+)" of relation/i.exec(message) ??
    /column "?([A-Za-z0-9_]+)"? does not exist/i.exec(message);
  return match?.[1] ?? null;
}

/** Превращает сбои Supabase/Postgres в короткие русские сообщения для UI. */
export function describeError(error: unknown): string {
  const message = rawMessage(error);
  const code = errorCode(error);

  if (code === '42P17' || /infinite recursion/i.test(message)) {
    return 'Политики доступа Supabase настроены неверно: примени supabase/schema.sql в SQL Editor.';
  }
  if (code === '42702' || /is ambiguous/i.test(message)) {
    return 'Схема Supabase устарела: выполни supabase/schema.sql в SQL Editor и повтори синхронизацию.';
  }
  if (code === 'P0002') {
    return 'Код приглашения не найден. Проверь его у партнёра.';
  }
  if (code === '42501' || /row-level security/i.test(message)) {
    return 'Нет доступа к этому бюджету. Войди заново.';
  }
  if (/Invalid login credentials/i.test(message)) {
    return 'Неверный e-mail или пароль';
  }
  if (/Email not confirmed/i.test(message)) {
    return 'Подтверди e-mail: мы отправили письмо при регистрации';
  }
  if (/User already registered/i.test(message)) {
    return 'Этот e-mail уже зарегистрирован — войди вместо регистрации';
  }
  if (/Password should be at least|password.*too short/i.test(message)) {
    return `Пароль должен быть не короче ${MIN_PASSWORD_LENGTH} символов`;
  }
  if (/Unable to validate email address|invalid email/i.test(message)) {
    return 'Проверь формат e-mail';
  }
  if (/signups? (not allowed|disabled)/i.test(message)) {
    return 'Регистрация отключена в настройках Supabase';
  }
  if (/Network request failed|Failed to fetch|fetch failed|timed? ?out|ENOTFOUND/i.test(message)) {
    return 'Нет подключения к интернету';
  }
  if (!isSupabaseConfigured) {
    return 'Облако не настроено: добавь ключи Supabase в .env';
  }
  return message;
}
