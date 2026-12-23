"use client";

import { MailOpen } from "lucide-react";
import Link from "next/link";
import { apiFetch } from "@/lib/apiClient";
import { useLoad } from "@/lib/useLoad";

export function CapsuleReminder() {
  const { data, state } = useLoad(() =>
    apiFetch<{ ready: number }>("/api/capsules?reminder=1", { cache: "no-store" }));
  if (state !== "ready" || !data?.ready) return null;
  return (
    <Link href="/capsules" className="flex min-h-12 items-center gap-3 rounded-md border border-brass/40 bg-panel p-3 text-sm">
      <MailOpen size={20} className="shrink-0 text-brass" aria-hidden="true" />
      <span>Невидимка принёс послание из прошлого</span>
      <span className="ml-auto whitespace-nowrap text-brass">{data.ready} →</span>
    </Link>
  );
}
