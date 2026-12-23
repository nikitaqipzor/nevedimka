# PROJECT.md

Project-level briefing for all agents.

## What This Project Is
«Невидимка» — персональный AI-наставник, Telegram-бот, Mini App/PWA и студия публикаций. Приложение находится в [`nevidimka/`](nevidimka/README.md) и использует npm workspaces и PostgreSQL.

## Who It Serves
Пользователям, которые ведут личный путь, фиксируют результаты и публикуют выбранные материалы.

## Current Phase
- Реализованы ядро бота, Mini App, текстовые и видео-публикации в Telegram. Instagram и Threads подключены для пилотного использования.

## Current Priority
Поддерживать ежедневный цикл и публикации. Команды проверки и локального запуска описаны в [docs/COMMANDS.md](docs/COMMANDS.md).

## Non-Goals
- Публикация без подтверждения пользователя и расширение пилотных интеграций на сторонние аккаунты.

## Risk Areas
- Authentication
- Authorization
- Публикации в сторонние сервисы
- Database schema
- Production configuration

## Required Reading
Agents must read in this order:
1. `PROJECT.md`
2. `SECURITY.md`
3. `docs/AI_CONTEXT.md`
4. `docs/COMMANDS.md`
5. `docs/ARCHITECTURE.md`
6. `docs/DECISIONS.md`
7. `docs/API_CONTRACTS.md` when relevant
8. `docs/KNOWN_BUGS.md` when relevant
9. `TASKS.md`
10. `tasks/lessons.md`

## Memory Hierarchy
- Session memory is advisory.
- `docs/DECISIONS.md` is the source of truth for decisions.
- `docs/ARCHITECTURE.md` is the source of truth for architecture.
- `SECURITY.md` is the source of truth for security rules.
