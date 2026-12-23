import { useEffect, useRef, useState } from "react";
import { audioMime, formats, requestTranscript, secondsLimit, voiceLimit } from "./audio";

const types = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];

function recorderType() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined" ||
      typeof MediaRecorder.isTypeSupported !== "function") return;
  return types.find(type => MediaRecorder.isTypeSupported(type));
}

type Phase = "idle" | "permission" | "recording" | "ready" | "sending";

export function useRecording(append: (value: string) => void) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [canRecord, setCanRecord] = useState(false);
  const [inTelegram, setInTelegram] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [hint, setHint] = useState("");
  const clip = useRef<Blob | null>(null);
  const current = useRef<MediaRecorder | null>(null);
  const operation = useRef<AbortController | null>(null);

  function release() {
    operation.current?.abort();
    operation.current = null;
    const recorder = current.current;
    current.current = null;
    if (recorder) {
      if (recorder.state !== "inactive") recorder.stop();
      recorder.stream.getTracks().forEach(track => track.stop());
    }
    clip.current = null;
  }

  function discard(message = "") {
    release();
    setHint(message);
    setPhase("idle");
  }

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    setInTelegram(Boolean(tg?.initData || (tg?.platform && tg.platform !== "unknown")));
    setCanRecord(Boolean(recorderType()));
    function stopOnHide() {
      if (!document.hidden) return;
      const recorder = current.current;
      if (recorder?.state === "recording") recorder.stop();
      else if (!recorder && !clip.current && operation.current) discard();
    }
    document.addEventListener("visibilitychange", stopOnHide);
    return () => {
      document.removeEventListener("visibilitychange", stopOnHide);
      release();
    };
  }, []);

  function select(blob: Blob) {
    // Some file pickers label voice notes as generic files or video/webm.
    // The server independently probes the streams and rejects video.
    if (blob instanceof File && !formats.has(audioMime(blob.type))) {
      const extension = blob.name.split(".").at(-1)?.toLowerCase();
      const type = new Map([
        ["ogg", "audio/ogg"], ["oga", "audio/ogg"], ["opus", "audio/ogg"], ["webm", "audio/webm"],
        ["m4a", "audio/mp4"], ["wav", "audio/wav"], ["mp3", "audio/mpeg"], ["aac", "audio/aac"],
      ]).get(extension ?? "");
      if (type) blob = blob.slice(0, blob.size, type);
    }
    if (!blob.size) return discard("Запись пустая. Запиши фразу ещё раз.");
    if (blob.size > voiceLimit) return discard("Запись больше 6 МБ. Выбери короткий фрагмент.");
    if (!formats.has(audioMime(blob.type))) return discard("Выбери аудио WebM, OGG, M4A, MP3, AAC или WAV.");
    clip.current = blob;
    setHint("");
    setPhase("ready");
  }

  async function record() {
    if (operation.current || clip.current) return;
    const mime = recorderType();
    if (!mime) return discard("В этом окне запись недоступна. Выбери аудиофайл.");
    const controller = new AbortController();
    operation.current = controller;
    setPhase("permission");
    setHint("");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const stopTracks = () => stream?.getTracks().forEach(track => track.stop());
      if (controller.signal.aborted) return stopTracks();
      const recorder = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64000 });
      current.current = recorder;
      const chunks: Blob[] = [];
      let size = 0;
      recorder.ondataavailable = ({ data }) => {
        chunks.push(data);
        size += data.size;
        if (size > voiceLimit && recorder.state === "recording") recorder.stop();
      };
      recorder.onerror = () => {
        if (!controller.signal.aborted) discard("Запись прервалась. Попробуй ещё раз.");
      };
      recorder.onstop = () => {
        stopTracks();
        if (controller.signal.aborted) return;
        operation.current = null;
        current.current = null;
        controller.abort();
        select(new Blob(chunks, { type: recorder.mimeType || mime }));
      };
      recorder.start(500);
      const start = Date.now();
      setElapsed(0);
      setPhase("recording");
      const timer = setInterval(() => {
        const seconds = Math.floor((Date.now() - start) / 1000);
        setElapsed(seconds);
        if (seconds >= secondsLimit && recorder.state === "recording") recorder.stop();
      }, 250);
      controller.signal.addEventListener("abort", () => clearInterval(timer), { once: true });
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      if (!controller.signal.aborted) discard("Микрофон недоступен. Разреши доступ в Telegram и настройках устройства или выбери аудиофайл.");
    }
  }

  async function send() {
    if (!clip.current || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setPhase("sending");
    setHint("");
    try {
      const transcript = await requestTranscript(clip.current, controller.signal);
      if (controller.signal.aborted) return;
      append(transcript);
      discard("Проверь текст перед сохранением.");
    } catch (err) {
      if (controller.signal.aborted) return;
      operation.current = null;
      setPhase("ready");
      setHint(err instanceof TypeError ? "Проверь соединение и повтори распознавание." : (err as Error).message);
    }
  }

  return {
    phase, canRecord, inTelegram, hint, elapsed, record, select, send,
    stop: () => { if (current.current?.state === "recording") current.current.stop(); },
    cancel: () => discard(), clearHint: () => setHint(""),
  };
}
