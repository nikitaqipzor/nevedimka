"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { GhostButton } from "@/components/ui";
import type { Take } from "@/lib/reelPlan";

export const soundTypes = "audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav,audio/ogg,audio/webm";

export function useUrl(file?: Blob) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  return url;
}

export function Thumbnail({ take }: { take: Take }) {
  const src = useUrl(take.file);
  const classes = "h-[72px] w-12 shrink-0 rounded-sm bg-base object-cover";
  return take.file.type.startsWith("video/") ? (
    <video src={src || undefined} muted playsInline preload="metadata" className={classes} />
  ) : (
    <img src={src || undefined} alt={take.label} className={classes} />
  );
}

export function SaveToPhone({ file }: { file: File }) {
  const [error, setError] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    setSupported(!!navigator.canShare?.({ files: [file] }));
  }, [file]);
  if (!supported) return null;
  return (
    <div>
      <GhostButton className="w-full" onClick={async () => {
        setError(false);
        try {
          await navigator.share({ files: [file] });
        } catch (e) {
          if ((e as Error).name !== "AbortError") setError(true);
        }
      }}>Сохранить на телефон или поделиться</GhostButton>
      {error && <p role="alert">Не удалось открыть меню. Попробуй «Скачать MP4» в браузере.</p>}
    </div>
  );
}

export function Recorder({
  file,
  onChange,
  onBusy,
  story = false,
}: {
  file?: File;
  onChange: (f?: File) => void;
  onBusy: (b: boolean) => void;
  story?: boolean;
}) {
  const mic = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);
  const [recording, setRecording] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!recording) return;
    const start = Date.now();
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 250);
    return () => clearInterval(id);
  }, [recording]);
  const [problem, setProblem] = useState("");
  const url = useUrl(file);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      mic.current?.stream.getTracks().forEach((t) => t.stop());
      onBusy(false);
    };
  }, [onBusy]);
  async function start() {
    let stream: MediaStream | undefined;
    setProblem("");
    setRequesting(true);
    setElapsed(0);
    onBusy(true);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(
        (v) => MediaRecorder.isTypeSupported(v),
      );
      const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      mic.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      const timeout = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 88000);
      recorder.onstop = () => {
        clearTimeout(timeout);
        recorder.stream.getTracks().forEach((t) => t.stop());
        if (!alive.current) return;
        setRecording(false);
        onBusy(false);
        const take = new File(chunks, "voice", { type: (recorder.mimeType || chunks[0]?.type || type || "audio/mp4").split(";")[0] });
        if (take.size) onChange(take);
        else setProblem("Запись пуста. Попробуй ещё раз.");
      };
      recorder.start();
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setProblem("Не удалось открыть микрофон. Разреши запись или выбери файл.");
      onBusy(false);
    } finally {
      if (alive.current) setRequesting(false);
    }
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-dim">
        {story ? "Что ты решил сделать? Что произошло сегодня? Чем всё закончилось? Для первого ролика хватит 15–30 секунд. Максимум 88 секунд и 160 слов."
          : "Прочитай все фразы по порядку за 88 секунд. Время слов определит Whisper на твоём ПК."}
      </p>
      <GhostButton
        disabled={requesting}
        className="flex w-full items-center justify-center gap-2"
        onClick={() => {
          if (recording) {
            if (mic.current?.state === "recording") mic.current.stop();
          }
          else void start();
        }}
      >
        {recording ? (
          <>
            <Square size={15} /> Остановить запись · {elapsed} с
          </>
        ) : (
          <>
            <Mic size={16} /> {requesting ? "Разреши доступ к микрофону" : file ? "Записать заново" : "Записать голос"}
          </>
        )}
      </GhostButton>
      <label className="block text-sm">
        Или выбери запись
        <input
          type="file"
          accept={soundTypes}
          disabled={recording || requesting}
          onChange={(e) => onChange(e.target.files?.[0])}
          className="mt-2 block w-full text-xs file:mr-2 file:border-0 file:bg-panel-raised file:p-2 file:text-ink"
        />
      </label>
      {url && !recording && <audio src={url} controls className="w-full" />}
      {problem && <p role="alert">{problem}</p>}
    </div>
  );
}

export async function sampleShots(): Promise<Take[]> {
  const img = await createImageBitmap(await (await fetch("/reel-180.png")).blob());
  const labels = [
    "Кроссовки у двери",
    "Телефон",
    "Шнурки",
    "Выход из дома",
    "Пробежка",
    "Остановка",
    "Такса",
    "Дневник",
  ];
  try {
    return await Promise.all(
      labels.map(async (label, i) => {
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(img.width / 4) - 7;
        canvas.height = Math.floor(img.height / 2) - 7;
        canvas
          .getContext("2d")!
          .drawImage(
            img,
            Math.floor(((i % 4) * img.width) / 4) + 3,
            Math.floor(i / 4) * Math.floor(img.height / 2) + 3,
            canvas.width,
            canvas.height,
            0,
            0,
            canvas.width,
            canvas.height,
          );
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject()), "image/jpeg", 0.95),
        );
        return { label, file: new File([blob], i + ".jpg", { type: "image/jpeg" }) };
      }),
    );
  } finally {
    img.close();
  }
}
