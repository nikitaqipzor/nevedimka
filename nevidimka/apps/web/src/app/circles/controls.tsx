import { useState } from "react";
import { GhostButton, PrimaryButton } from "@/components/ui";
import type { CircleCommand, CircleMember, CircleRoom } from "@nevidimka/db";

export type Run = (command: CircleCommand) => Promise<boolean>;
export type RoomProps = { room: CircleRoom; me: CircleMember; run: Run };
export const field = "mt-1.5 block min-h-11 w-full min-w-0 rounded-sm border bg-panel-raised px-3 py-2 text-base text-ink";
export const quiet = "text-xs leading-relaxed text-ink-dim";
export const link = "inline-flex min-h-11 items-center gap-2 text-sm text-brass disabled:opacity-50";

export function Confirm({ label, hint, onConfirm }: {
  label: string; hint: string; onConfirm: () => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="min-h-11 text-sm text-ink-dim underline decoration-line underline-offset-4"
    onClick={() => setOpen(true)}>{label}</button>;
  return <div className="space-y-3 py-2">
    <p className="text-sm text-ink">{hint}</p>
    <div className="flex flex-wrap gap-2">
      <GhostButton onClick={() => setOpen(false)}>Отмена</GhostButton>
      <PrimaryButton onClick={async () => { if (await onConfirm()) setOpen(false); }}>{label}</PrimaryButton>
    </div>
  </div>;
}
