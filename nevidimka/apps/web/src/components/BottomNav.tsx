"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sun, Compass, Clapperboard, NotebookPen, MoreHorizontal } from "lucide-react";

const ITEMS = [
  { href: "/today", label: "Сегодня", icon: Sun },
  { href: "/path", label: "Путь", icon: Compass },
  { href: "/journal", label: "Дневник", icon: NotebookPen },
  { href: "/studio", label: "Студия", icon: Clapperboard },
  { href: "/more", label: "Ещё", icon: MoreHorizontal },
] as const;

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Разделы"
      className="north-nav fixed inset-x-0 bottom-0 z-10 mx-auto max-w-md border-t border-line bg-base/95 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="flex">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = href === "/more"
            ? pathname !== "/mentor" && !ITEMS.slice(0, -1).some(item => pathname === item.href || pathname.startsWith(item.href + "/"))
            : pathname === href || pathname.startsWith(href + "/");
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className="flex flex-col items-center gap-1 py-2.5 text-[10px] tracking-wide"
              >
                <Icon
                  size={20}
                  strokeWidth={1.75}
                  className={active ? "text-brass" : "text-ink-faint"}
                />
                <span className={active ? "text-ink" : "text-ink-faint"}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
