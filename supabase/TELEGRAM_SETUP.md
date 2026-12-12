# Telegram-напоминания Vesper

Доставка напоминаний о платежах и поступлениях в Telegram: бот на webhook,
рассылка по расписанию через `pg_cron`, настройки и привязка чата — в приложении.

## Что понадобится

| Что | Где взять |
| --- | --- |
| Бот и токен | [@BotFather](https://t.me/BotFather) → `/newbot` → `TELEGRAM_BOT_TOKEN` |
| Username бота | BotFather отдаёт его вместе с токеном, без `@` |
| Ref проекта | `ndtvjcdofegejnymakmx` (он же в `supabase/config.toml`) |
| Secret key проекта | Dashboard → Settings → API keys → `sb_secret_…`, имя ключа — `cron_key` |
| Supabase CLI | `supabase --version` (v2+), вход: `supabase login` |

## 1. Схема

`supabase/schema.sql` создаёт `user_notification_channels` и
`sent_reminder_logs` и включает RLS. Файл идемпотентен — применяйте его целиком
в Dashboard → SQL Editor после каждого изменения схемы.

Проверка:

```sql
select table_name from information_schema.tables
where table_schema = 'public'
  and table_name in ('user_notification_channels', 'sent_reminder_logs');
```

Клиент пишет только строку своего аккаунта (политики `auth.uid() = user_id`),
`sent_reminder_logs` доступны исключительно service-role.

## 2. Секреты функций

```bash
supabase link --project-ref ndtvjcdofegejnymakmx
supabase secrets set \
  TELEGRAM_BOT_TOKEN="123456789:AA..." \
  TELEGRAM_WEBHOOK_SECRET="$(openssl rand -hex 32)"
```

`TELEGRAM_WEBHOOK_SECRET` — произвольная строка; её же получит `setWebhook`,
и вебхук отвергнет любой запрос без заголовка `X-Telegram-Bot-Api-Secret-Token`.

Ключ для `pg_cron` создаётся один раз в Dashboard → Settings → API keys и должен
называться **`cron_key`** (тип `secret`, формат `sb_secret_…`). Имя важно:
`auth: 'secret'` в `@supabase/server` принимает только ключ с именем `default`,
поэтому функция объявляет `auth: 'secret:cron_key'`. Legacy JWT-ключи
(`anon` / `service_role`, `eyJ…`) этот слой не принимает вообще — вызов с ними
всегда даёт `401 INVALID_API_KEY`, даже если PostgREST такой ключ считает
валидным.

## 3. Деплой функций

```bash
supabase functions deploy telegram-webhook dispatch-telegram-reminders telegram-test
```

`verify_jwt` берётся из `supabase/config.toml`:

| Функция | `verify_jwt` | Кто вызывает | Проверка |
| --- | --- | --- | --- |
| `telegram-webhook` | `false` | Telegram | `X-Telegram-Bot-Api-Secret-Token` |
| `dispatch-telegram-reminders` | `false` | `pg_cron` | `auth: 'secret:cron_key'` (ключ `cron_key` в `apikey`) |
| `telegram-test` | `true` | приложение | JWT пользователя |

Если CLI игнорирует `config.toml`, добавьте флаг:
`supabase functions deploy telegram-webhook --no-verify-jwt`.

## 4. Webhook бота

```bash
export SUPABASE_REF=ndtvjcdofegejnymakmx
export TELEGRAM_BOT_TOKEN=123456789:AA...
export TELEGRAM_WEBHOOK_SECRET=<та же строка, что в секретах>

curl -sS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
  -d "url=https://${SUPABASE_REF}.supabase.co/functions/v1/telegram-webhook" \
  -d "secret_token=${TELEGRAM_WEBHOOK_SECRET}" \
  -d 'allowed_updates=["message"]'

curl -sS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo"
```

Логи: `supabase functions logs telegram-webhook --tail`. Отозвать webhook:
`curl "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/deleteWebhook"`.

## 5. Рассылка по расписанию (`pg_cron` + `pg_net`)

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Секреты кладутся в Vault: pg_cron не хранит ключ в тексте задания.
select vault.create_secret('https://ndtvjcdofegejnymakmx.supabase.co',
  'vesper_project_url', 'Vesper: URL проекта для cron');
select vault.create_secret('sb_secret_...',
  'vesper_secret_key', 'Vesper: secret key для cron');

-- Повторный запуск блока не должен плодить задания.
do $block$
begin
  if exists (select 1 from cron.job where jobname = 'vesper-telegram-reminders') then
    perform cron.unschedule('vesper-telegram-reminders');
  end if;
end;
$block$;

select cron.schedule(
  'vesper-telegram-reminders',
  '*/10 * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'vesper_project_url')
      || '/functions/v1/dispatch-telegram-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'vesper_secret_key'),
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'vesper_secret_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  ) as request_id;
  $job$
);
```

В `vesper_secret_key` лежит ключ `cron_key` (`sb_secret_…`), но не legacy
`service_role`: в `apikey` ключ читается слоем `@supabase/server`, а он legacy
JWT не принимает. `Authorization: Bearer` дублирует тот же ключ — так вызов
переживёт прокси, который перекладывает `apikey` в стандартный заголовок.

Ротация ключа: создать новый `secret`-ключ с именем `cron_key` в Dashboard,
затем обновить Vault — задание менять не нужно, оно читает значение оттуда:

```sql
select vault.update_secret(
  (select id from vault.secrets where name = 'vesper_secret_key'),
  'sb_secret_...',
  'vesper_secret_key',
  'Vesper: secret key для cron'
);
```

Проверка: `select * from cron.job;`, `select * from cron.job_run_details order by start_time desc limit 10;`,
ответы функций — `select * from net._http_response order by created desc limit 10;`
(ожидаемый `status_code` — `200`; `401` с `INVALID_API_KEY` означает, что в
Vault лежит не тот ключ или он не назван `cron_key`).

Ручной прогон:

```bash
export SUPABASE_REF=ndtvjcdofegejnymakmx
export SUPABASE_CRON_KEY=sb_secret_...   # ключ cron_key

curl -i -X POST "https://${SUPABASE_REF}.supabase.co/functions/v1/dispatch-telegram-reminders" \
  -H "apikey: ${SUPABASE_CRON_KEY}" \
  -H "Authorization: Bearer ${SUPABASE_CRON_KEY}" \
  -H "Content-Type: application/json" \
  -d '{}'
```

Ответ: `{ "channels": 1, "payments": 12, "sent": 2, "failed": 0, "unlinked": 0 }`.

## 6. Приложение

```bash
# .env (локально) — и та же переменная в EAS-профиле для сборок
EXPO_PUBLIC_TELEGRAM_BOT_USERNAME=vesper_reminder_bot
```

Без неё карточка «Уведомления в Telegram» остаётся видимой, но кнопка
подключения выключена и объясняет, чего не хватает.

## Как это работает

1. В «Аккаунт» → «Подключить Telegram» приложение генерирует одноразовый код
   (`link_code`, живёт 15 минут) и открывает `https://t.me/<bot>?start=<code>`.
2. Пользователь нажимает Start: webhook находит строку по коду, сохраняет
   `telegram_chat_id` и `telegram_username`, очищает код и подтверждает в чате.
   `/stop` или `/disconnect` отвязывают чат.
3. Приложение пушит `global_reminders_enabled`, `global_reminder_time`,
   `global_days_before` и `timezone` устройства при каждом изменении настроек и
   при открытии. Один раз на устройство настройки подтягиваются из облака,
   чтобы новое устройство не начинало с нуля.
4. Каждые 10 минут `dispatch-telegram-reminders` пересчитывает расписания в
   часовом поясе пользователя, отправляет наступившие окна и пишет
   `sent_reminder_logs`.

### Какие записи напоминают

Как и локальные пуши: у платежа включён флаг «Напоминание» в его карточке,
у поступления — тот же флаг или `remind_on_date`. Глобальный переключатель
напоминаний выключает всё; глобальные время и срок — значения по умолчанию для
записей, у которых своих нет.

### Защита от дублей

`trigger_key` равен `relative` (обычное окно «за N дней») или `custom`
(абсолютный момент «Своё»). Уникальный ключ
`(user_id, payment_id, due_date, trigger_key)` не даёт отправить одно и то же
напоминание дважды, даже если cron запустится параллельно. Логи старше
120 дней удаляются самим диспетчером.

Окно опоздания — 2 часа: если прогон пропущен, напоминание всё равно уйдёт, но
не «догоняет» события недельной давности. Если Telegram отвечает 403 (бот
заблокирован) или «chat not found», привязка снимается автоматически.
