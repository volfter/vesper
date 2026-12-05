import { isSupabaseConfigured } from '@/lib/supabase';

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

/** Turns Supabase/Postgres failures into short Russian messages for the UI. */
export function describeError(error: unknown): string {
  const message = rawMessage(error);
  const code = errorCode(error);

  if (code === '42P17' || /infinite recursion/i.test(message)) {
    return 'Политики доступа Supabase настроены неверно: примените supabase/schema.sql в SQL Editor.';
  }
  if (code === '42702' || /is ambiguous/i.test(message)) {
    return 'Схема Supabase устарела: выполните supabase/schema.sql в SQL Editor и повторите синхронизацию.';
  }
  if (code === 'P0002') {
    return 'Код приглашения не найден. Проверьте его у партнёра.';
  }
  if (code === '42501' || /row-level security/i.test(message)) {
    return 'Нет доступа к этому бюджету. Войдите заново.';
  }
  if (/Invalid login credentials/i.test(message)) {
    return 'Неверный e-mail или пароль';
  }
  if (/Email not confirmed/i.test(message)) {
    return 'Подтвердите e-mail: мы отправили письмо при регистрации';
  }
  if (/User already registered/i.test(message)) {
    return 'Этот e-mail уже зарегистрирован — войдите вместо регистрации';
  }
  if (/Password should be at least|password.*too short/i.test(message)) {
    return 'Пароль должен быть не короче 6 символов';
  }
  if (/Unable to validate email address|invalid email/i.test(message)) {
    return 'Проверьте формат e-mail';
  }
  if (/signups? (not allowed|disabled)/i.test(message)) {
    return 'Регистрация отключена в настройках Supabase';
  }
  if (/Network request failed|Failed to fetch|fetch failed|timed? ?out|ENOTFOUND/i.test(message)) {
    return 'Нет подключения к интернету';
  }
  if (!isSupabaseConfigured) {
    return 'Облако не настроено: добавьте ключи Supabase в .env';
  }
  return message;
}
