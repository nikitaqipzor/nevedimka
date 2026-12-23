"use client";

import { useRef, useState } from "react";
import { ArrowUpRight, ChevronRight, Mic, Paperclip, Square } from "lucide-react";
import type { IncubatorReview } from "@nevidimka/db";
import { MAX_TEXT_LENGTH, type Idea } from "@nevidimka/shared-types";
import { ApiError, apiFetch } from "@/lib/apiClient";
import { useLoad } from "@/lib/useLoad";
import { EmptyState, GhostButton, LoadState, PrimaryButton } from "@/components/ui";
import { useDictation } from "./dictation";
import { useRecording } from "./recording";
import { secondsLimit } from "./audio";
import { Review } from "./Review";

const endpoint = "/api/ideas/incubator";
const voiceOnly = process.env.NEXT_PUBLIC_VOICE_ONLY === "1";
const limit = MAX_TEXT_LENGTH.ideaText;
const date = new Intl.DateTimeFormat("ru", { day: "numeric", month: "short" });

async function loadIdeas() {
  const [inbox, statuses] = await Promise.all([
    apiFetch<{ ideas: Idea[]; aiConfigured: boolean }>("/api/ideas"),
    voiceOnly ? { reviewed: [] as string[] } : apiFetch<{ reviewed: string[] }>(endpoint).catch(() => ({ reviewed: [] })),
  ]);
  return { ...inbox, reviewed: new Set(statuses.reviewed) };
}

export default function IdeasPage() {
  const { data, state, error, reload } = useLoad(loadIdeas);
  const canAnalyze = !voiceOnly && data?.aiConfigured;
  const [input, setInput] = useState("");
  const voice = useDictation(input, setInput);
  const recorder = useRecording(text => setInput(value => [value.trimEnd(), text].filter(Boolean).join(" ")));
  const audioFile = useRef<HTMLInputElement>(null);
  const { phase } = recorder;
  // Web Speech can send audio to a browser provider. The personal app only uses local Whisper.
  const allowBrowserSpeech = !voiceOnly && voice.supported;
  const useMic = recorder.canRecord && (recorder.inTelegram || !allowBrowserSpeech);
  const listening = voice.listening || phase === "recording";
  const [busy, setBusy] = useState<"saving" | "analyzing" | null>(null);
  const [opened, setOpened] = useState<{ idea: Idea; review: IncubatorReview } | null>(null);
  const [notice, setNotice] = useState("");
  const [issue, setIssue] = useState("");
  const [retry, setRetry] = useState<Idea | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const locked = busy !== null || voice.listening || phase !== "idle";
  const disabled = locked || !input.trim() || input.length > limit;

  async function submit(analyze: boolean, saved?: Idea) {
    if (locked || (!saved && disabled)) return;
    setBusy(saved ? "analyzing" : "saving");
    setIssue("");
    setNotice("");
    setRetry(null);
    voice.clearHint();
    recorder.clearHint();
    let idea = saved;
    try {
      if (!idea) {
        const result = await apiFetch<{ idea: Idea; created: boolean }>(endpoint, {
          method: "POST", body: JSON.stringify({ action: "save", text: input.trim() }),
        });
        idea = result.idea;
        setInput("");
        setNotice(result.created ? "Идея сохранена." : "Такая идея уже есть в списке.");
        void reload();
      }
      if (analyze) {
        setBusy("analyzing");
        const { review } = await apiFetch<{ review: IncubatorReview }>(endpoint, {
          method: "POST", body: JSON.stringify({ action: "analyze", ideaId: idea.id }),
        });
        setOpened({ idea, review });
        setNotice("");
      }
    } catch (err) {
      setIssue(err instanceof ApiError ? err.message : "Нет ответа. Проверь соединение и повтори запрос.");
      setNotice("");
      if (idea) setRetry(idea);
    } finally {
      setBusy(null);
    }
  }

  if (opened) {
    return <Review {...opened} onBack={() => { setOpened(null); void reload(); }} />;
  }

  return (
    <div className="px-5 pb-6 pt-6">
      <h1 className="text-2xl font-semibold tracking-tight">{voiceOnly ? "Диктовка" : "Инкубатор идей"}</h1>
      <p className="mt-1 text-sm leading-relaxed text-ink-dim">
        {voiceOnly ? "Надиктуй мысль или выбери аудио. После распознавания текст можно отредактировать."
          : canAnalyze ? "Запиши замысел. Разбери с AI риски, ресурсы и первые шаги." : "Сохрани мысль, чтобы вернуться к ней позже."}
      </p>
      <section className="mt-5" aria-label="Новая идея">
        <div className={`overflow-hidden rounded-md border bg-panel focus-within:border-brass-dim ${listening ? "border-brass" : "border-line"}`}>
          <textarea
            value={input}
            onChange={event => { setInput(event.target.value); voice.clearHint(); recorder.clearHint(); }}
            readOnly={locked}
            aria-label="Текст идеи"
            aria-invalid={input.length > limit}
            placeholder="Запиши мысль, не переключаясь на неё сейчас…"
            rows={4}
            className="block w-full resize-y bg-transparent p-3 text-[16px] leading-relaxed text-ink placeholder:text-ink-dim"
          />
          <div className="mx-3 flex min-h-12 items-center justify-between gap-2 border-t border-line">
            {phase === "ready" || phase === "sending" ? (
              <button className="min-h-11 text-sm text-brass" disabled={phase === "sending"} onClick={recorder.send}>
                {phase === "sending" ? "Распознаю…" : "Распознать"}
              </button>
            ) : phase === "permission" ? <span className="text-xs text-ink-dim">Жду доступ…</span> : allowBrowserSpeech || useMic ? (
              <button className="flex min-h-11 items-center gap-2 text-sm text-brass disabled:opacity-50"
                onClick={() => {
                  setNotice(""); setIssue(""); voice.clearHint(); recorder.clearHint();
                  if (phase === "recording") recorder.stop();
                  else if (useMic && !voice.listening) void recorder.record();
                  else voice.toggle();
                }}
                disabled={busy !== null} aria-pressed={listening}>
                {listening ? <Square size={15} fill="currentColor" aria-hidden /> : <Mic size={17} aria-hidden />}
                {listening ? "Остановить" : "Надиктовать"}
              </button>
            ) : null}
            {phase !== "idle" ? (
              <button className="min-h-11 text-sm text-ink-dim" onClick={recorder.cancel}>Отмена</button>
            ) : <>
              <button className="flex min-h-11 items-center gap-1 text-xs text-ink-dim"
                aria-label="Выбрать аудиофайл" disabled={locked} onClick={() => audioFile.current?.click()}>
                <Paperclip size={15} aria-hidden /> Аудио
              </button>
              <input hidden type="file" ref={audioFile} accept="audio/*,.ogg,.m4a,.webm" onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file && !locked) {
                  setNotice(""); setIssue(""); voice.clearHint(); recorder.select(file);
                }
              }} />
              <span className={`font-mono text-xs ${input.length > limit ? "text-brass" : "text-ink-dim"}`}>
                {input.length}/{limit}
              </span>
            </>}
          </div>
        </div>
        <div aria-live="polite" className="mt-2 text-xs leading-relaxed text-ink-dim">
          {phase === "recording" ? `Идёт запись · ${recorder.elapsed} из ${secondsLimit} с`
            : voice.listening ? "Слушаю… Текст появится в поле выше."
            : recorder.hint || voice.hint || (!allowBrowserSpeech && !recorder.canRecord
              ? "Здесь можно выбрать запись или надиктовать с клавиатуры телефона." : "")}
          {phase === "ready" && <p>{voiceOnly
            ? "«Распознать» передаст запись через ngrok на твой ПК. Там её обработает Whisper."
            : "«Распознать» отправит аудио на сервер и в сервис распознавания. В идеях сохранится только текст после твоего подтверждения."}</p>}
          {input.length > limit && <p className="text-brass">Сократи текст на {input.length - limit} зн.</p>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {!canAnalyze ? <PrimaryButton className="min-h-11 grow" disabled={disabled} onClick={() => submit(false)}>Сохранить идею</PrimaryButton> : <>
            <GhostButton className="min-h-11 grow" disabled={disabled} onClick={() => submit(false)}>Сохранить</GhostButton>
            <PrimaryButton className="min-h-11 grow" disabled={disabled} onClick={() => submit(true)}>Разобрать с AI</PrimaryButton>
          </>}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-ink-dim">
          {voiceOnly ? "На ПК сохраняется только текст после нажатия кнопки. Запись до 90 секунд, файл до 6 МБ."
            : canAnalyze ? "При разборе идея сохранится. Задачи добавишь после просмотра." : "Идеи остаются личными."}
        </p>
      </section>

      <div role="status" className="mt-3 text-sm text-brass">
        {busy === "saving" ? "Сохраняю…" : busy === "analyzing" ? "Готовлю разбор…" : notice}
      </div>
      {issue && <div role="alert" className="mt-3 border-l-2 border-warn pl-3 text-sm">
        {issue}
        {retry && <button disabled={locked} className="block min-h-11 text-brass" onClick={() => submit(true, retry)}>Повторить разбор</button>}
      </div>}

      <section className="mt-6" aria-label="Хранилище идей">
        <h2 className="mb-2 flex items-center justify-between font-semibold">
          Сохранённые идеи
          {data && <span className="font-mono text-sm font-normal text-ink-dim">{data.ideas.length}</span>}
        </h2>
        <LoadState state={state} error={error} onRetry={reload} />
        {state === "offline" && <GhostButton className="mt-2 w-full" onClick={reload}>Повторить</GhostButton>}
        {data?.ideas.length === 0 && <EmptyState title="Здесь появится первая идея" hint="Например, игра о родном городе или план первого забега." />}
        {data?.ideas.map(idea => {
          const reviewed = data.reviewed.has(idea.id);
          const long = idea.text.length > 160 || idea.text.split("\n").length > 4;
          const collapsed = long && expanded !== idea.id;
          return (
            <article key={idea.id} className="border-t border-line pt-4">
              <p className={`whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere] ${collapsed ? "line-clamp-4" : ""}`}>{idea.text}</p>
              {long && <button className="min-h-11 text-sm text-ink-dim underline underline-offset-4"
                aria-expanded={!collapsed} onClick={() => setExpanded(collapsed ? idea.id : null)}>
                {collapsed ? "Прочитать целиком" : "Свернуть"}
              </button>}
              <div className="flex items-center justify-between gap-2 text-xs">
                <time className="font-mono text-ink-dim" dateTime={idea.createdAt}>{date.format(new Date(idea.createdAt))}</time>
                {voiceOnly || (!canAnalyze && !reviewed) ? <button className="min-h-11 text-sm text-brass" disabled={locked}
                  onClick={async () => {
                    try { await navigator.clipboard.writeText(idea.text); setNotice("Текст скопирован."); }
                    catch { setIssue("Скопируй текст вручную, выделив его."); }
                  }}>Скопировать</button> : <button className="flex min-h-11 items-center gap-1 text-sm text-brass disabled:opacity-50"
                  disabled={locked} onClick={() => {
                    window.scrollTo(0, 0);
                    void submit(true, idea);
                  }}>
                  {reviewed ? <>Открыть разбор <ChevronRight size={15} aria-hidden /></> : <>Разобрать с AI <ArrowUpRight size={15} aria-hidden /></>}
                </button>}
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
