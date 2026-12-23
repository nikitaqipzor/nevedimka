"use client";

import { useRef, useState, type FormEvent } from "react";
import { CheckCircle2, LockKeyhole, Paperclip, X } from "lucide-react";
import { GhostButton, Panel, PrimaryButton } from "@/components/ui";
import { type Envelope, type Inbox, dateLabel } from "./types";

const terms = { week: "Неделя", month: "Месяц", halfYear: "Полгода", year: "Год" };

export function Composer({ choices, onSealed }: { choices: Inbox["choices"]; onSealed: () => void }) {
  const [term, setTerm] = useState<Envelope["term"]>("month");
  const [letter, setLetter] = useState("");
  const [file, setFile] = useState<File>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Envelope>();
  const [busy, setBusy] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  const requestId = useRef("");
  const choice = choices.find(item => item.term === term)!;

  function edited() {
    requestId.current = "";
    setError("");
  }

  function attach(selected?: File) {
    edited();
    if (upload.current) upload.current.value = "";
    if (selected && (!selected.size || selected.size > 20 * 1024 * 1024 ||
        !["image/jpeg", "image/png", "video/mp4"].includes(selected.type))) {
      setError("Выберите JPEG, PNG или MP4 до 20 МБ.");
      setFile(undefined);
    } else {
      setFile(selected);
    }
  }

  async function seal(event: FormEvent) {
    event.preventDefault();
    if (busy || (!letter.trim() && !file)) return;
    setBusy(true);
    setError("");
    try {
      requestId.current ||= crypto.randomUUID();
      const form = new FormData();
      form.set("id", requestId.current);
      form.set("term", term);
      form.set("letter", letter);
      if (file) form.set("file", file);
      const response = await fetch("/api/capsules", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok || !result.item) {
        setError(result.message || "Не удалось запечатать капсулу. Попробуйте ещё раз.");
        return;
      }
      setSaved(result.item);
      setLetter("");
      attach();
      onSealed();
    } catch {
      setError("Нет подтверждения. Повторите отправку без изменений, чтобы избежать копии.");
    } finally {
      setBusy(false);
    }
  }

  if (saved) return (
    <Panel>
      <div role="status">
        <CheckCircle2 aria-hidden="true" className="mb-3 text-brass" />
        <h2 className="text-lg font-medium">Капсула запечатана</h2>
        <p className="mt-2 text-sm">Вернётся {dateLabel(saved.deliverAt, saved.timezone, true)} · {saved.timezone}</p>
      </div>
      <GhostButton className="mt-4 w-full" onClick={() => setSaved(undefined)}>Написать ещё</GhostButton>
    </Panel>
  );

  return (
    <Panel>
      <form onSubmit={seal}>
        <fieldset disabled={busy} className="min-w-0">
          <legend className="text-lg font-medium">Себе в будущее</legend>
          <label className="mt-3 block">
            <span className="sr-only">Письмо себе</span>
            <textarea className="min-h-28 w-full resize-y rounded-sm border bg-base p-3 leading-6 placeholder:text-ink-dim"
              value={letter} maxLength={4000} rows={4}
              onChange={event => { edited(); setLetter(event.target.value); }}
              placeholder="Что тебя сейчас волнует? Чего хочешь достичь к моменту встречи?" />
          </label>
          <div className="flex items-center justify-between gap-2">
            <input ref={upload} type="file" className="hidden" accept="image/jpeg,image/png,video/mp4"
              onChange={event => attach(event.target.files?.[0])} />
            {file ? (
              <button type="button" aria-label="Убрать вложение" onClick={() => attach()}
                className="flex min-h-11 min-w-0 items-center gap-2 text-sm text-brass">
                <span className="truncate">{file.name}</span><X size={17} className="shrink-0" />
              </button>
            ) : (
              <button type="button" className="flex min-h-11 items-center gap-2 text-sm text-brass"
                onClick={() => upload.current?.click()}>
                <Paperclip size={16} /> Фото или видео
              </button>
            )}
            <span className="text-xs tabular-nums text-ink-dim">{letter.length}/4000</span>
          </div>
          <p className="text-xs leading-5 text-ink-dim">JPEG, PNG или MP4 (H.264) до 20 МБ. Можно без письма.</p>
          <fieldset className="mt-5">
            <legend className="text-sm">Через сколько вернуть?</legend>
            <div className="mt-2 grid grid-cols-4 gap-1">
              {choices.map(({ term: value }) => (
                <button key={value} type="button" aria-pressed={term === value}
                  onClick={() => { if (value !== term) { edited(); setTerm(value); } }}
                  className={`min-h-11 rounded-sm border text-xs sm:text-sm ${term === value
                    ? "border-brass bg-brass/10 text-brass" : "text-ink-dim"}`}>
                  {terms[value]}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="mt-4 border-y border-dashed py-3" aria-live="polite">
            <p className="text-sm font-medium">{dateLabel(choice.deliverAt, choice.timezone, true)}</p>
            <p className="mt-1 text-xs text-ink-dim">Часовой пояс при отправке · {choice.timezone}</p>
          </div>
          <p className="my-3 text-xs leading-5 text-ink-dim">
            Сохраню цель, этапы и до 10 последних незакрытых задач для сверки. Открыть раньше срока или изменить послание нельзя.
          </p>
          {error && <p role="alert" className="mb-3 text-sm text-ink">{error}</p>}
          <PrimaryButton disabled={busy || (!letter.trim() && !file)}
            className="flex min-h-12 w-full items-center justify-center gap-2">
            <LockKeyhole size={16} /> {busy ? "Запечатываю…" : "Запечатать капсулу"}
          </PrimaryButton>
        </fieldset>
      </form>
    </Panel>
  );
}
