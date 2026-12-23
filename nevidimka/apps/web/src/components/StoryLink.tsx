import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export function StoryLink() {
  return (
    <Link href="/story" className="group mt-3 flex items-center gap-3 rounded-md border border-line bg-panel px-4 py-4 hover:bg-panel-raised">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-base font-medium text-ink">
          История развития
          <ArrowUpRight size={16} aria-hidden="true" className="shrink-0 text-brass" />
        </div>
        <p className="mt-1 text-xs leading-relaxed text-ink-dim">Записи, итоги и твой фильм за 180 дней</p>
      </div>
      <svg viewBox="0 0 96 64" aria-hidden="true" className="w-[26%] max-w-24 shrink-0 text-brass">
        <path d="M0 2h96M0 62h96" stroke="currentColor" strokeWidth="3" strokeDasharray="5 4" opacity=".65" />
        <path d="M0 9h96v46H0z" fill="#20242a" />
        <circle cx="71" cy="23" r="10" fill="currentColor" />
        <path d="M0 42 22 22l12 11 13-9 16 15 10-5 23 10v11H0z" fill="#5B7C99" />
        <path d="M0 40 13 33l20 12 21-8 17 9 25-10v19H0z" fill="#2a2e35" />
        <path d="M26 55c0-6 30-7 21-12s-5-4 7-6c-9 3-10 3-3 6s-4 8-10 12" fill="currentColor" />
        <path d="M7 9v46M89 9v46" stroke="#191c20" strokeWidth="4" />
      </svg>
    </Link>
  );
}
