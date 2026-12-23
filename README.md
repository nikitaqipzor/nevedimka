# Невидимка

Telegram-бот, Mini App и студия публикаций. Исходный код находится в папке [nevidimka](nevidimka/). Ветка для продолжения разработки — `main`.

## На новом компьютере

Установите Git и Node.js с npm. В CI используется Node.js 20. Выполните команды в терминале.

```sh
git clone --branch main https://github.com/nikitaqipzor/nevedimka.git
cd nevedimka/nevidimka
npm ci
npm run typecheck
npm run build
```

Обратите внимание на написание имён. Репозиторий называется **nevedimka**, а внутри него каталог приложения называется **nevidimka**. Чтобы видеть все инструкции и макеты в редакторе, откройте корневую папку репозитория.

## Дизайн «Спектр»

[Шесть экранов](docs/design/spectrum/preview/Spectrum-six.png) · [Видео](docs/design/spectrum/preview/Spectrum-HD.mp4) · [Дизайн-система](docs/design/spectrum/preview/Spectrum-System.pdf)

Откройте файл [Spectrum.html](docs/design/spectrum/preview/Spectrum.html) в браузере из клона. Для просмотра макета не нужны сервер и ключи. Переключатель шрифтов находится в разделе «Ещё → Настройки». Данные демонстрационные. [Исходники и сборка макета](docs/design/spectrum/README.md).

## Запуск и проверка приложения

- [Команды и PostgreSQL](docs/COMMANDS.md) · [Руководство запуска](LAUNCH_GUIDE.md) · [Архитектура](docs/ARCHITECTURE.md)
- Создайте локальный файл `nevidimka/.env` по [шаблону](nevidimka/.env.example). Получите ключи и настройки окружения из своего защищённого хранилища. Токены, сеансы, пользовательские файлы и рабочая база в репозиторий не входят.
- Для локальной разработки используйте отдельный PostgreSQL 16. Применяйте миграции только к выбранной базе. Для рабочего запуска нужны разные роли подключения к PostgreSQL. Не запускайте второй экземпляр бота с тем же токеном одновременно с первым.
- Для `npm test` нужны изолированный тестовый PostgreSQL с возможностью создавать базы и роли, `ffmpeg`, `ffprobe` и Chromium из `npx playwright install chromium`. Перед запуском задайте тестовый `DATABASE_URL` в окружении процесса.
- [Текущие задачи](TASKS.md) · [Ограничения и известные ошибки](docs/KNOWN_BUGS.md) · [Безопасность](SECURITY.md)

