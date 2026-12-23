import Link from "next/link";
import { BarChart3, BookOpen, ChevronRight, Compass, History, Lightbulb, Mail, PenSquare, Settings, UserRoundPen, UsersRound, Video } from "lucide-react";
import { StoryLink } from "@/components/StoryLink";
import { features } from "@/lib/features";

const GROWTH = [
  { href: "/ideas", label: "Инкубатор идей", hint: "От первой мысли до задач на сегодня", icon: Lightbulb },
  { href: "/profile-map", label: "Карта личности", hint: "Что тебе важно и как это меняется", icon: UserRoundPen },
  { href: "/capsules", label: "Капсула времени", hint: "Письмо, фото или видео себе в будущее", icon: Mail },
  { href: "/circles", label: "Совместное развитие", hint: "Закрытые комнаты и цели с друзьями", icon: UsersRound },
];

const TOOLS = [
  ...(features.education ? [{ href: "/learn", label: "Обучение", hint: "Короткие уроки, проверка знаний и практика", icon: BookOpen }] : []),
  { href: "/studio", label: "Студия контента", hint: "Подготовка и публикация постов", icon: PenSquare },
  { href: "/studio/video", label: "Видео-посты", hint: "Превью, подтверждение, публикация", icon: Video },
  { href: "/studio/history", label: "История публикаций", hint: "Редактировать или удалить уже опубликованное", icon: History },
  { href: "/analytics", label: "Аналитика", hint: "Выполнение плана, фокус, самочувствие", icon: BarChart3 },
  { href: "/skills", label: "Карта навыков", hint: "Прогресс по направлениям", icon: Compass },
  { href: "/settings", label: "Настройки", hint: "Часовой пояс и время напоминаний", icon: Settings },
];

// Deliberately NOT in the list above: /onboarding is only reachable from the
// empty states on Today and Path. Once a mission exists, create_mission
// answers 409 (one active mission per user — migration 008), so a permanent
// entry here would be a link to a dead end. Changing an existing mission is
// done in place on the Path screen instead.

function Menu({ items }: { items: typeof GROWTH }) {
  return (
    <ul className="mt-3 divide-y divide-line rounded-md border border-line bg-panel">
      {items.map(({ href, label, hint, icon: Icon }) => (
        <li key={href}>
          <Link href={href} className="flex items-center gap-3 px-4 py-3.5 hover:bg-panel-raised">
            <Icon aria-hidden="true" size={20} strokeWidth={1.75} className="shrink-0 text-brass" />
            <div className="flex-1">
              <div className="text-sm font-medium text-ink">{label}</div>
              <div className="mt-0.5 text-xs leading-relaxed text-ink-dim">{hint}</div>
            </div>
            <ChevronRight aria-hidden="true" size={15} className="shrink-0 text-ink-dim" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function MorePage() {
  return (
    <div className="px-5 pt-6">
      <h1 className="text-xl font-medium text-ink">Моё развитие</h1>
      <StoryLink />
      <Menu items={GROWTH} />
      <h2 className="mt-7 text-base font-medium text-ink">Инструменты и настройки</h2>
      <Menu items={TOOLS} />
    </div>
  );
}
