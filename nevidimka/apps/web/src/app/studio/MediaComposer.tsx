"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import type { StoryDraft } from "@/lib/storyToStudio";
import { Eyebrow, GhostButton, Panel, PrimaryButton } from "@/components/ui";

const names = { telegram: "Telegram", instagram: "Instagram", threads: "Threads" };
type Platform = keyof typeof names;
const labels = {
  queued: "В очереди", sending: "Отправляется", published: "Опубликовано",
  failed: "Ошибка отправки", uncertain: "Требует сверки на площадке",
};
type Delivery = {
  id: string; uploadId: string; platform: Platform; status: keyof typeof labels;
  caption: string; mime: string; externalId: string | null;
};
type Studio = { profiles?:Partial<Record<Platform,string>>; platforms: Platform[]; deliveries: Delivery[] };
const formats = ["image/jpeg", "image/png", "video/mp4"];

export function MediaComposer({ story, onClearStory }: { story?: StoryDraft; onClearStory: () => void }) {
  const [studio, setStudio] = useState<Studio>();
  const [refresh, setRefresh] = useState(0);
  const [offline, setOffline] = useState(false);
  const [upload, setUpload] = useState<{ file: File; id: string }>();
  const [preview, setPreview] = useState("");
  const [caption, setCaption] = useState("");
  const [selected, setSelected] = useState<Platform[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const sending = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!story?.file) return;
    setUpload({ file: story.file, id: crypto.randomUUID() });
    setCaption(story.caption);
    setSelected([]);
  }, [story]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const result = await apiFetch<Studio>("/api/studio", { cache: "no-store", signal: controller.signal });
        if (controller.signal.aborted) return;
        setStudio(result);
        setOffline(false);
        if (result.deliveries.some(d => d.status === "queued" || d.status === "sending")) {
          timer = setTimeout(load, 4000);
        }
      } catch {
        if (!controller.signal.aborted) setOffline(true);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [refresh]);

  useEffect(() => {
    if (!upload) return;
    const url = URL.createObjectURL(upload.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [upload]);

  const deliveries = studio?.deliveries ?? [];
  const recorded = upload && deliveries.some(d => d.uploadId === upload.id);
  const locked = busy || unconfirmed || !!recorded;
  const ready = !story?.reel && upload && preview && caption.length <= 500 && selected.length > 0 && selected.every(p => studio?.platforms.includes(p));

  function reset() {
    onClearStory();
    setUpload(undefined);
    setPreview("");
    setSelected([]);
    setCaption("");
    setUnconfirmed(false);
    setError("");
    if (input.current) input.current.value = "";
  }

  function previewFailed() {
    if (locked || !upload) return;
    if (upload.file.type === "video/mp4") {
      setError("Браузер не воспроизводит этот ролик. Проверь файл перед отправкой. Сервер проверит кодек MP4.");
      return;
    }
    setError("Не удалось открыть файл. Проверь формат и выбери другой файл.");
    setUpload(undefined);
    setPreview("");
    if (input.current) input.current.value = "";
  }

  async function publish() {
    if (!ready || !upload || sending.current || recorded) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setAccepted(false);
    try {
      const body = new FormData();
      if(story?.reel)body.set("reelVersion",story.reel.id);
      body.set("file", upload.file);
      body.set("caption", caption.trim());
      body.set("id", upload.id);
      selected.forEach(p => body.append("platforms", p));
      const response = await fetch("/api/studio", { method: "POST", body });
      const result = await response.json();
      if (response.ok && result.ok === true) {
        reset();
        setAccepted(true);
      } else if (response.status >= 400 && response.status < 500 && !unconfirmed) {
        setError(result.message || "Проверь файл и выбранные площадки.");
      } else {
        setUnconfirmed(true);
      }
    } catch {
      setUnconfirmed(true);
    } finally {
      sending.current = false;
      setBusy(false);
      setRefresh(n => n + 1);
    }
  }

  const groups = new Map<string, Delivery[]>();
  for (const d of deliveries) {
    if (!groups.has(d.uploadId)) groups.set(d.uploadId, []);
    groups.get(d.uploadId)!.push(d);
  }

  return (
    <Panel className="mt-4 space-y-3">
      <h2 className="text-base font-medium text-ink">Фото или видео</h2>
      <fieldset disabled={locked} className="min-w-0 space-y-3">
        <label className="block text-xs text-ink-dim">
          JPEG, PNG или MP4 (H.264) до 20 МБ. PNG будет преобразован в JPEG.
          <input
            id="studio-file" type="file" ref={input} accept={formats.join(",")}
            className="mt-2 block w-full truncate text-xs file:mr-2 file:rounded-sm file:border-0 file:bg-panel-raised file:px-3 file:py-3 file:text-ink"
            onChange={e => {
              const file = e.target.files?.[0];
              onClearStory();
              setAccepted(false);
              setPreview("");
              setUpload(undefined);
              setError("");
              if (!file) return;
              if (!formats.includes(file.type) || !file.size || file.size > 20 * 1024 * 1024) {
                setError("Выбери непустой файл JPEG, PNG или MP4 до 20 МБ.");
                e.target.value = "";
                return;
              }
              setUpload({ file, id: crypto.randomUUID() });
            }}
          />
        </label>
        {story?.reel && <div className="space-y-1 text-sm">
          <p className="text-brass">Reels · версия {story.reel.revision}</p>
          <p className="text-ink-dim">Публикация Reels закрыта до проверки площадок. Можно скачать MP4.</p>
          {studio?.platforms.map(p=><p key={p}>{names[p]} · профиль {studio.profiles?.[p]||"не определён"}</p>)}
          {preview&&<a download="life-reel.mp4" className="inline-block py-2 text-brass underline" href={preview}>Скачать эту версию</a>}
        </div>}
        {story && <GhostButton onClick={reset}>Убрать черновик из истории</GhostButton>}
        {upload && preview && (upload.file.type === "video/mp4"
          ? <video src={preview} controls playsInline onError={previewFailed} className="max-h-72 w-full rounded-sm object-contain" />
          : <img src={preview} alt="Предпросмотр публикации" onError={previewFailed} className="max-h-72 w-full rounded-sm object-contain" />)}
        <label className="block text-xs text-ink-dim">
          Подпись · {caption.length}/500
          <textarea id="studio-caption" rows={3} maxLength={Math.max(500, caption.length)} value={caption}
            placeholder="Необязательно" onChange={e => setCaption(e.target.value)}
            className="mt-1 block w-full rounded-sm border border-line bg-panel-raised p-2.5 text-sm text-ink" />
        </label>
        {caption.length > 500 && <p role="alert" className="text-sm text-ink">Сократи подпись до 500 символов, чтобы продолжить.</p>}
        <div className="flex flex-wrap gap-2">
          {(Object.keys(names) as Platform[]).map(p => {
            const available = !story?.reel && studio?.platforms.includes(p);
            return (
              <label key={p} className={`flex min-h-11 items-center gap-2 rounded-sm border border-line px-2 text-sm ${available ? "text-ink" : "text-ink-faint"}`}>
                <input type="checkbox" id={`studio-${p}`} checked={selected.includes(p)} disabled={!available}
                  onChange={e => setSelected(e.target.checked ? [...selected, p] : selected.filter(item => item !== p))} />
                {names[p]}
              </label>
            );
          })}
        </div>
      </fieldset>
      {offline && <GhostButton onClick={() => setRefresh(n => n + 1)}>Не удалось обновить статусы. Повторить</GhostButton>}
      {studio && !studio.platforms.length && <p className="text-sm text-ink-dim">Нет доступных площадок. Канал Telegram можно подключить в настройках.</p>}
      {error && <p role="alert" className="text-sm text-warn">{error}</p>}
      {unconfirmed && !recorded && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-warn">Сервер не подтвердил приём. Проверь статусы ниже. Повтор сохранит номер отправки.</p>
          <GhostButton disabled={busy} onClick={() => setRefresh(n => n + 1)}>Проверить статус</GhostButton>
        </div>
      )}
      {accepted && <p role="status" className="text-sm text-ink">Отправка принята. Проверь статусы площадок ниже.</p>}
      {recorded ? <GhostButton onClick={reset} disabled={busy}>Отправка найдена. Подготовить другую</GhostButton> : (
        <PrimaryButton className="w-full" disabled={busy || !ready} onClick={publish}>
          {busy ? "Отправляю…" : unconfirmed ? "Повторить запрос" : "Опубликовать"}
        </PrimaryButton>
      )}
      {groups.size > 0 && <Eyebrow>Последние отправки</Eyebrow>}
      {[...groups].map(([id, rows]) => (
        <div key={id} className="space-y-1 border-t border-line pt-2 text-sm">
          <p className="line-clamp-2 break-words text-ink">{rows[0].caption || (rows[0].mime.startsWith("video/") ? "Видео" : "Фото")}</p>
          {rows.map(d => (
            <div key={d.id} className="flex justify-between gap-2 text-xs text-ink-dim">
              <span>{names[d.platform]}</span>
              <span className={d.status === "uncertain" || d.status === "failed" ? "text-right text-warn" : "text-right"}>{labels[d.status]}</span>
            </div>
          ))}
        </div>
      ))}
    </Panel>
  );
}
