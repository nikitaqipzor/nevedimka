# Команды «Невидимки»

Все команды ниже запускаются из каталога `nevidimka/` внутри репозитория. Базовое окружение проекта и CI используют Node.js 20, npm и PostgreSQL 16.

## Установка и проверка

| Действие | Команда |
| --- | --- |
| Установить зависимости по lockfile | `npm ci` |
| Проверить типы всех workspace | `npm run typecheck` |
| Собрать приложение и фоновые процессы | `npm run build` |
| Запустить полный набор тестов | `npm test` |
| Проверить один workspace | `npm run build:typescript`, затем, например, `npm test --workspace=apps/web` |
| Отфильтровать тесты Mini App | `npm test --workspace=apps/web -- --test-name-pattern="ручная публикация"` |

Для полного набора нужны отдельный тестовый PostgreSQL с правом создавать временные базы и роли, `ffmpeg` и `ffprobe` в PATH, а также Chromium (`npx playwright install chromium`). Задайте тестовый `DATABASE_URL` в окружении процесса. Тесты Telegram, OpenAI и Meta используют локальные заглушки. CI описан в [workflow](../.github/workflows/ci.yml).

## Локальный запуск

Для [недельного пилота](WEEK_PILOT.md) используйте отдельный тестовый PostgreSQL и все миграции, включая `020_circle_reports.sql` и `020_reels.sql`. Рабочая база для проверки не используется. Запускайте веб-приложение из workspace `apps/web`, чтобы Tailwind загрузил его настройки. Для автомонтажа требуется запущенный воркер с ffmpeg, ffprobe, фильтром drawtext и кириллическим шрифтом. За уведомления о капсулах отвечает процесс бота. Инструкция по каждой функции доступна в [описании разделов](ARCHITECTURE.md#личное-и-совместное-развитие).

После сборки TypeScript и настройки отдельной тестовой базы проверку изоляции и совпадающих дат монтажа запускают командой `node --import tsx --test packages/db/test/growth-privacy.test.ts`. Проверка реального монтажа встроена в `npm test --workspace=apps/worker`.

Задайте переменные процесса по [шаблону окружения](../nevidimka/.env.example) или используйте отдельный локальный файл `.env`, исключённый из Git. Для настройки реального Telegram смотрите [руководство запуска](../LAUNCH_GUIDE.md).

| Процесс | Команда, если переменные уже экспортированы |
| --- | --- |
| Telegram-бот | `npm run dev:bot` |
| Mini App/PWA | `npm run dev --workspace=apps/web` |
| Воркер видео и соцсетей | `npm run dev --workspace=apps/worker` |

Если переменные лежат только в `.env` в каталоге приложения, явно передайте файл: `node --env-file=.env --import tsx apps/bot/src/index.ts`, `node --env-file=.env node_modules/next/dist/bin/next dev apps/web` или `node --env-file=.env --import tsx apps/worker/src/index.ts`.

## PostgreSQL

При заданном в окружении процесса `DATABASE_URL` примените SQL-миграции командой `npm run db:migrate`. Если URL находится только в `.env` в каталоге приложения, используйте `node --env-file=.env --import tsx packages/db/src/migrate.ts`. Миграции и их обратные процедуры лежат в [packages/db/migrations](../nevidimka/packages/db/migrations/). Откат через `npm run db:migrate:down` применяйте только к подтверждённой базе и после проверки влияния.

## Диагностика интеграций

После `npm run build:typescript` команда `npm run social:check` делает запросы чтения к настроенным сервисам. Проверка подтверждает доступ к профилям Meta и право бота на публикацию в заданном канале Telegram. Для доступности медиа нужен отдельный внешний HTTPS-адрес. Описание очереди и тестовой публикации есть в [README](../nevidimka/README.md#публикация-в-instagram-x-и-threads).

### Локальный монтаж Reels

Из `nevidimka` на настроенном тестовом окружении Windows — `npm run dev --workspace=apps/web -- -H 127.0.0.1 -p 3000`, затем `/studio/reel`. Проверка на отдельном стенде — `node scripts/life-reel/verify.mjs 3000`. [Требования и сценарий проверки](../nevidimka/scripts/life-reel/README.md).

## Разделение подключений

Для рабочего запуска заполните DATABASE_URL ограниченной ролью и SYSTEM_DATABASE_URL привилегированной ролью. Docker Compose передаёт оба адреса отдельно. В тестовой среде используйте только изолированный PostgreSQL. Не направляйте тесты в рабочую базу.
