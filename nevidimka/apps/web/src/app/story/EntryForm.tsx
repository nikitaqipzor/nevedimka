"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Paperclip, Square, X } from "lucide-react";
import { GhostButton, Panel, PrimaryButton } from "@/components/ui";
import type { StoryBook } from "../api/story/book";

const maxSize = 20 * 1024 * 1024;

export function DiaryMedia({ mime, url }: { mime: string; url: string }) {
  if (mime.startsWith("image/")) {
    // Session-protected URLs must be requested by the browser itself.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="Фотография из дневника" loading="lazy" className="max-h-72 w-full rounded-sm object-contain" />;
  }
  return mime.startsWith("audio/")
    ? <audio controls preload="none" className="w-full" src={url} />
    : <video controls playsInline preload="metadata" className="max-h-80 w-full rounded-sm bg-black" src={url} />;
}

function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return url && <DiaryMedia mime={file.type} url={url} />;
}

export function EntryForm({ book, onClose, onSaved }: {
  book: StoryBook; onClose: () => void; onSaved: (notice: string) => void;
}) {
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File>();
  const [transcribe, setTranscribe] = useState(true);
  const [mission, setMission] = useState("");
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const current = recorder.current;
      if (current) {
        current.onstop = null;
        if (current.state !== "inactive") current.stop();
        current.stream.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  function attach(next?: File) {
    if (!next) return;
    if (!next.size || next.size > maxSize) return setError("Выберите файл до 20 МБ.");
    setError("");
    setFile(next);
  }

  async function record() {
    if (recorder.current) {
      if (recorder.current.state !== "inactive") recorder.current.stop();
      return;
    }
    setError("");
    setBusy(true);
    let stream: MediaStream | undefined;
    try {
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"]
        .find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const mic = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];
      let size = 0;
      let failed = false;
      mic.ondataavailable = event => {
        size += event.data.size;
        chunks.push(event.data);
        if (size > maxSize - 65536 && mic.state === "recording") mic.stop();
      };
      mic.onerror = () => { failed = true; setError("Запись прервалась. Попробуйте ещё раз."); };
      mic.onstop = () => {
        mic.stream.getTracks().forEach(track => track.stop());
        recorder.current = null;
        setRecording(false);
        if (!failed) attach(new File(chunks, "voice." + mimeType.split(/[;/]/)[1], { type: mimeType.split(";")[0] }));
      };
      mic.start(1000);
      recorder.current = mic;
      setRecording(true);
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      setError("Микрофон недоступен. Проверьте разрешение или прикрепите аудиофайл.");
    } finally { setBusy(false); }
  }

  async function save() {
    setBusy(true);
    setError("");
    const data = new FormData();
    data.set("date", book.end);
    data.set("text", note);
    if (file) data.set("file", file);
    if (!transcribe) data.set("transcribe", "off");
    if (mission) data.set("mission", mission);
    try {
      const res = await fetch("/api/story/entries", { method: "POST", body: data });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.message ?? "Не удалось сохранить запись.");
      } else onSaved((await res.json()).notice ?? "");
    } catch {
      setError("Не удалось сохранить запись. Проверьте подключение.");
    } finally { setBusy(false); }
  }

  return <Panel className="space-y-3">
    <div className="flex items-center justify-between">
      <h2 className="font-medium">Запись за {book.end.split("-").reverse().join(".")}</h2>
      <button aria-label="Закрыть запись" disabled={busy} onClick={onClose} className="p-2 text-ink-dim"><X size={18} /></button>
    </div>
    <textarea rows={3} maxLength={3000} aria-label="Запись дня" placeholder="Что сегодня получилось? Что хочется запомнить?"
      className="w-full rounded-sm border border-line bg-base p-3 text-base" value={note}
      disabled={busy} onChange={e => setNote(e.target.value)} />
    {book.missions.length > 0 && <select value={mission} aria-label="Связать запись с целью"
      className="w-full rounded-sm border border-line bg-base p-2.5 text-sm" disabled={busy}
      onChange={e => setMission(e.target.value)}>
      <option value="">Без привязки к цели</option>
      {book.missions.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
    </select>}
    <input className="hidden" type="file" ref={input}
      accept="image/jpeg,image/png,video/mp4,video/webm,audio/webm,audio/mp4,audio/ogg,audio/mpeg,audio/wav"
      onChange={e => { attach(e.target.files?.[0]); e.target.value = ""; }} />
    {file ? <>
      <Preview file={file} />
      {file.type.startsWith("audio/") && <label className="flex items-start gap-2 text-sm text-ink-dim">
        <input type="checkbox" checked={transcribe} disabled={busy} className="mt-1 accent-brass"
          onChange={e => setTranscribe(e.target.checked)} />
        Расшифровать первые 90 секунд на сервере без передачи аудио сторонним сервисам
      </label>}
      <button className="text-sm text-brass" disabled={busy} onClick={() => setFile(undefined)}>Убрать файл</button>
    </> : <>
      <div className="flex flex-wrap gap-2">
        {!recording && <GhostButton className="flex flex-1 items-center justify-center gap-2" disabled={busy}
          onClick={() => input.current?.click()}><Paperclip size={16} />Файл</GhostButton>}
        <GhostButton className="flex flex-1 items-center justify-center gap-2" disabled={busy} onClick={record}>
          {recording ? <><Square className="text-brass" size={16} />Остановить запись</> : <><Mic size={16} />Голос</>}
        </GhostButton>
      </div>
      <p className="text-xs leading-relaxed text-ink-dim">Фото JPEG или PNG, видео MP4 (H.264), WebM или аудио до 20 МБ.</p>
    </>}
    {error && <p role="alert" className="text-sm text-brass">{error}</p>}
    <PrimaryButton disabled={busy || recording || (!note.trim() && !file)} onClick={save} className="w-full">
      {busy ? file?.type.startsWith("audio/") && transcribe ? "Распознаю речь…" : "Подождите…" : "Сохранить в истории"}
    </PrimaryButton>
    <p className="text-xs leading-relaxed text-ink-dim">Запись останется личной и сможет попасть в ваши фильмы вместе со звуком.</p>
  </Panel>;
}
