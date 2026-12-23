"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowUp, ChevronRight, Film, Plus, X } from "lucide-react";
import { GhostButton, PrimaryButton } from "@/components/ui";
import { stageStoryForStudio } from "@/lib/storyToStudio";
import {
  draftLines,
  example,
  matchShots,
  shortStory,
  shotLimit,
  uploadLimit,
  wordCount,
  type Scene,
  type Take,
} from "@/lib/reelPlan";
import { SaveToPhone, Recorder, sampleShots, soundTypes, Thumbnail, useUrl } from "./media";
import {
  latest,
  restore,
  persist,
  transcribe,
  cancel,
  phases,
  media,
  history,
  failure,
  type Draft,
  type Version,
} from "./persistence";
import { Cut, analyse } from "./Cut";
import { Diary } from "./Diary";
import { useAuthStatus } from "@/components/AuthProvider";

const field = "mt-1.5 w-full rounded-sm border border-line bg-panel p-2.5 text-sm text-ink";
const picker =
  "block w-full text-xs file:mr-2 file:rounded-sm file:border-0 file:bg-panel-raised file:p-3 file:text-ink";
type Fact = { id: string; text: string; source?: string; file?: File };

export default function ReelPage() {
  const router = useRouter();
  const {pilot} = useAuthStatus();
  const top = useRef<HTMLDivElement>(null);
  const [local, setLocal] = useState<boolean>();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [facts, setFacts] = useState<Fact[]>([]);
  const [takes, setTakes] = useState<Take[]>([]);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [speaker, setSpeaker] = useState("Pavel");
  const [fromVoice, setFromVoice] = useState(true);
  const [repeats, setRepeats] = useState(false);
  const [voice, setVoice] = useState<File>();
  const [bed, setBed] = useState("auto");
  const [music, setMusic] = useState<File>();
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const [working, setWorking] = useState("");
  const [demo, setDemo] = useState(false);
  const [omitted, setOmitted] = useState(0);
  const [showDiary, setShowDiary] = useState(false);
  const [output, setOutput] = useState<File>();
  const [caption, setCaption] = useState("");
  const [duration, setDuration] = useState(0);
  const url = useUrl(output);
  const script = scenes.map((s) => s.text).join(" ");
  const words = wordCount(script);
  const total = takes.reduce((v, t) => v + t.file.size, 0);
  const audio = speaker === "record" ? voice : undefined;
  const sound = bed === "custom" ? music : undefined;
  const move = (s: number) => {
    setStep(s);
    setError("");
    top.current?.scrollIntoView({ block: "start" });
  };
  useEffect(
    () => setLocal(!!pilot || (process.env.NODE_ENV === "development" && ["127.0.0.1", "localhost"].includes(location.hostname))),
    [pilot],
  );
  const [height, setHeight] = useState<1280 | 1920>(1280);
  const [delay, setDelay] = useState(0);
  const [version, setVersion] = useState<Version>();
  const [archive, setArchive] = useState<Version[]>([]);
  const [saving, setSaving] = useState("Восстанавливаю…");
  const [booted, setBooted] = useState(false);
  const [viewed, setViewed] = useState(false);
  const head = useRef("");
  const last = useRef<Draft | undefined>(undefined);
  const skip = useRef(true);
  const serial = useRef(Promise.resolve());
  const savingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const draft = useMemo<Draft>(
    () => ({
      schema: 1,
      title,
      notes,
      caption,
      demo,
      height,
      delay,
      speaker,
      scenes,
      takes,
      facts: facts.map((f) => ({
        id: f.id,
        text: f.text,
        source: f.source || "report",
        shot: f.file && takes.some((t) => t.file === f.file) ? takes.findIndex((t) => t.file === f.file) : undefined,
      })),
      voice: audio,
      music: bed === "auto" ? "auto" : sound,
    }),
    [title, notes, caption, demo, height, delay, speaker, scenes, takes, facts, audio, sound, bed],
  );
  const current = useRef(draft);
  current.current = draft;
  const active = !!version && ["queued", "speech", "editing", "checking"].includes(version.status);
  function report(e: unknown) {
    setError(e instanceof Error ? e.message : "Проверь соединение со студией.");
  }
  function refreshArchive() {
    void history().then(setArchive).catch(report);
  }
  function applyDraft(d: Draft) {
    setTitle(d.title);
    setNotes(d.notes);
    setCaption(d.caption);
    setDemo(d.demo);
    setTakes(d.takes);
    setFacts(d.facts.map((f) => ({ ...f, file: f.shot === undefined ? undefined : d.takes[f.shot]?.file })));
    setScenes(d.scenes);
    setHeight(d.height);
    setDelay(d.delay);
    setSpeaker(d.speaker);
    setVoice(d.voice);
    setFromVoice(!!d.voice || (!d.title && !d.notes && !d.facts.length));
    setMusic(d.music === "auto" ? undefined : d.music);
    setBed(d.music === "auto" ? "auto" : d.music ? "custom" : "none");
    setStep(d.scenes.length ? 1 : 0);
  }
  useEffect(() => {
    if (!local) return;
    let ignore = false;
    void (async () => {
      const row = await latest();
      if (ignore) return;
      if (row) {
        const restored = await restore(row);
        if (ignore) return;
        head.current = row.id;
        setVersion(row);
        applyDraft(restored);
        if (row.status === "failed") setError(failure(row.reason));
      }
      refreshArchive();
      setSaving("");
      setBooted(true);
    })().catch((e) => {
      if (!ignore) {
        report(e);
        setSaving("Не удалось восстановить версию");
      }
    });
    return () => {
      ignore = true;
    };
  }, [local]);

  async function save(enqueue: boolean) {
    clearTimeout(savingTimer.current);
    if (!enqueue && last.current === draft) return;
    setSaving("Сохраняю…");
    const next = serial.current.then(async () => {
      const row = await persist(draft, head.current, enqueue);
      head.current = row.id;
      last.current = draft;
      if (current.current === draft) {
        setVersion(row);
        setSaving("");
        if (enqueue) refreshArchive();
      }
    });
    serial.current = next.catch(() => {});
    try {
      await next;
    } catch (e) {
      setSaving("Не сохранено");
      report(e);
    }
  }
  useEffect(() => {
    if (!booted) return;
    if (skip.current) {
      skip.current = false;
      last.current = draft;
      return;
    }
    if (step === 2 || last.current === draft) return;
    setSaving("Есть изменения");
    savingTimer.current = setTimeout(() => void save(false), 800);
    return () => clearTimeout(savingTimer.current);
  }, [draft, booted]);
  useEffect(() => {
    if (!booted || !version || last.current !== draft || step === 2) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll(row: Version) {
      if (row.status === "ready") {
        const file = await media(row.id);
        if (stopped || current.current !== draft) return;
        setOutput(file);
        setDuration(0);
        setViewed(false);
        move(2);
        refreshArchive();
      } else if (["queued", "speech", "editing", "checking"].includes(row.status)) {
        timer = setTimeout(async () => {
          try {
            const next = await latest(row.id);
            if (!stopped && next) {
              setVersion(next);
              if (next.status === "failed") setError(failure(next.reason));
            }
          } catch (e) {
            if (!stopped) {
              report(e);
              timer = setTimeout(() => {
                if (!stopped) setVersion({ ...row });
              }, 3000);
            }
          }
        }, 1300);
      }
    }
    void poll(version).catch(report);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [version, booted, draft]);
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (saving && booted) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [saving, booted]);
  async function download(id: string) {
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await media(id));
      a.download = "life-reel.mp4";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (e) {
      report(e);
    }
  }
  function reset() {
    if (
      !confirm(
        "Начать новый ролик? Текущий монтажный план будет заменён. Скачай готовый MP4, если хочешь сохранить его.",
      )
    )
      return;
    setScenes([]);
    setTitle("");
    setNotes("");
    setCaption("");
    setFacts([]);
    setTakes([]);
    setDemo(false);
    setVoice(undefined);
    setMusic(undefined);
    setSpeaker("Pavel");
    setBed("auto");
    setOutput(undefined);
    setFromVoice(true);
    setRepeats(false);
    setOmitted(0);
    setDelay(0);
    setHeight(1280);
    move(0);
  }
  if (!local)
    return <div className="p-5">{local === false && "Монтаж доступен в локальной студии на компьютере."}</div>;

  function add(items: Take[]) {
    if (takes.length + items.length > shotLimit || total + items.reduce((n, i) => n + i.file.size, 0) > uploadLimit) {
      setError("Лимит на материалы — 24 кадра и 150 МБ.");
      return false;
    }
    setError("");
    setTakes((prev) => [...prev, ...items]);
    return true;
  }
  function toggle(fact: Fact, media?: Take) {
    if (facts.some((f) => f.id === fact.id)) {
      if (scenes.length && !confirm("Сбросить план и убрать запись?")) return;
      setScenes([]);
      const file = facts.find((f) => f.id === fact.id)?.file;
      setFacts(facts.filter((f) => f.id !== fact.id));
      if (file) {
        setTakes(takes.filter((t) => t.file !== file));
        setScenes([]);
      }
    } else if (!media || add([media])) setFacts([...facts, { ...fact, file: media?.file }]);
  }
  async function spokenPlan() {
    if (!takes.length || !voice) return setError("Добавь кадры и запиши рассказ.");
    if (total + voice.size + (sound?.size || 0) > uploadLimit) return setError("Общий лимит с аудио — 150 МБ.");
    if (scenes.length && !confirm("Заменить отредактированные фразы и кадры планом по записи?")) return;
    setWorking("Сохраняю кадры и запись…");
    setError("");
    try {
      await save(false);
      if (!head.current || last.current !== draft || current.current !== draft) return;
      setWorking("Распознаю речь и подбираю сцены…");
      const result = await transcribe(head.current);
      setScenes(result.scenes);
      setRepeats(result.repeats);
      setOmitted(0);
      setDemo(false);
      move(1);
    } catch (e) {
      report(e);
    } finally {
      setWorking("");
    }
  }
  async function plan() {
    if (scenes.length && !confirm("Заменить отредактированный сценарий и закреплённые кадры новым планом?")) return;
    const full = draftLines([...facts.map((f) => f.text), notes], title);
    const lines = shortStory(full);
    if (!lines.length || !takes.length) return setError("Нужны текст и хотя бы одно фото или видео.");
    if (lines.length > 32) return setError("Оставь до 32 фраз. Сейчас их " + lines.length + ".");
    setWorking("Сравниваю кадры…");
    try {
      const tags = await Promise.all(takes.map((t) => analyse(t.file)));
      const seen = new Set<string>();
      const labels = takes.map((t, i) => {
        const data = tags[i];
        if (data.hash && seen.has(data.hash)) return "";
        if (data.hash) seen.add(data.hash);
        return (t.label + " " + data.label).trim() || "Кадр";
      });
      const assigned = matchShots(lines, labels);
      setScenes(
        assigned.map((scene, i) => {
          const fact = facts.find((f) => draftLines([f.text], "").includes(scene.text));
          const shot = fact?.file ? takes.findIndex((t) => t.file === fact.file) : -1;
          const source = fact?.id || (i === 0 && title.trim() ? "title" : "notes");
          return { ...scene, shot: shot >= 0 ? shot : scene.shot, source };
        }),
      );
    } finally {
      setWorking("");
    }
    setRepeats(false);
    setOmitted(full.length - lines.length);
    setCaption(title.trim().slice(0, 500));
    setDemo(false);
    move(1);
  }
  async function sample() {
    setWorking("Готовлю пример…");
    setSpeaker("Pavel");
    try {
      const images = await sampleShots();
      setTakes(images);
      setScenes(example.map((s) => ({ ...s, manual: true, source: "demo" })));
      setDemo(true);
      setCaption("Я решил изменить свою жизнь за 180 дней. День первый.");
      move(1);
    } catch {
      setError("Не удалось загрузить пример. Повтори ещё раз.");
    } finally {
      setWorking("");
    }
  }
  function change(i: number, update: Partial<Scene>) {
    setScenes(
      scenes.map((s, j) =>
        i === j
          ? {
              ...s,
              ...update,
              manual: update.manual ?? true,
              source: update.text !== undefined ? "manual" : s.source,
            }
          : s,
      ),
    );
  }
  async function importNotes(files: File[]) {
    if (!files.length) return;
    try {
      if (files.reduce((n, f) => n + f.size, 0) > 30000) throw Error();
      const contents = await Promise.all(files.map((f) => f.text()));
      const text = [notes, ...contents].filter(Boolean).join("\n");
      if (text.length > 6000 || text.includes("\uFFFD")) throw Error();
      setNotes(text);
      setError("");
    } catch {
      setError("Выбери TXT в UTF-8. Вместе с введённым текстом — до 6000 знаков.");
    }
  }
  async function render() {
    if (!words || scenes.some((s) => !/[\p{L}\p{N}]/u.test(s.text)))
      return setError("Заполни или убери пустые фразы.");
    if (words > 160 || script.length > 2000) return setError("Сократи сценарий до 160 слов и 2000 знаков.");
    if (speaker === "record" && !voice) return setError("Запиши или выбери голосовую дорожку.");
    if (bed === "custom" && !music) return setError("Выбери музыкальную дорожку.");
    if (total + (audio?.size || 0) + (sound?.size || 0) > uploadLimit)
      return setError("Общий лимит с аудио — 150 МБ.");
    setWorking("Сохраняю версию…");
    setError("");
    try {
      await save(true);
    } finally {
      setWorking("");
    }
  }
  async function transfer() {
    if (!output || !version || !viewed) return;
    try {
      await stageStoryForStudio(await media(version.id), caption.trim(), {
        id: version.id,
        revision: version.revision,
      });
      router.push("/studio");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="px-5 pt-5" ref={top}>
      {pilot ? <p className="text-xs text-brass">Невидимка · Закрытая студия · Хранение 24 ч</p> : <Link href="/studio" className="inline-flex items-center gap-2 text-sm text-ink-dim">
        <ArrowLeft size={16} />
        Студия
      </Link>}
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Reels из моей жизни</h1>
      <div className="mb-5 mt-4 flex gap-1 text-xs">
        {["Материалы", "Сценарий", "Просмотр"].map((s, i) => (
          <span
            key={s}
            aria-current={i === step ? "step" : undefined}
            className={
              "flex-1 border-t-2 pt-2 " + (i === step ? "border-brass text-ink" : "border-line text-ink-dim")
            }
          >
            {i + 1}. {s}
          </span>
        ))}
      </div>
      <div className="mb-4 space-y-2 text-xs text-ink-dim">
        <div className="flex items-center justify-between gap-2">
          <span role="status">
            {version ? "Версия " + version.revision + " · " : ""}
            {saving || (version ? phases[version.status] : "")}
          </span>
          {active && version ? (
            <button className="p-2 text-brass" onClick={() => void cancel(version.id).catch(report)}>
              Отменить монтаж
            </button>
          ) : (
            booted &&
            version && (
              <button className="p-2 text-brass" onClick={reset}>
                Новый ролик
              </button>
            )
          )}
        </div>
        {active && <p>Можешь закрыть вкладку. Правки создадут отдельную версию.</p>}
        {!!archive.length && (
          <details
            onToggle={(e) => {
              if (e.currentTarget.open) refreshArchive();
            }}
          >
            <summary className="cursor-pointer">Предыдущие сборки</summary>
            {archive.map((v) => (
              <div className="flex items-center justify-between py-1" key={v.id}>
                Версия {v.revision} · {phases[v.status]}
                {v.status === "ready" && (
                  <button className="p-2 text-brass" onClick={() => void download(v.id)}>
                    Скачать
                  </button>
                )}
              </div>
            ))}
          </details>
        )}
      </div>
      <fieldset disabled={!!working || !booted} onChangeCapture={() => setError("")} className="min-w-0 space-y-5">
        {step === 0 && (
          <>
            <div className="grid grid-cols-2 gap-1 rounded-md border border-line bg-panel p-1">
              {["Свой голос", pilot ? "Из текста" : "Текст и дневник"].map((label, index) => (
                <button key={label} type="button" disabled={recording}
                  aria-pressed={fromVoice === (index === 0)}
                  className={"min-h-11 rounded-sm text-sm font-medium " + (fromVoice === (index === 0) ? "bg-brass text-black" : "text-ink-dim")}
                  onClick={() => {
                    setFromVoice(index === 0);
                    if (index === 0 && voice) setSpeaker("record");
                    if (index === 1 && speaker === "record") setSpeaker("Pavel");
                  }}>{label}</button>
              ))}
            </div>
            {!fromVoice && (<>
            <label className="block text-sm font-medium">
              С чего начнём?
              <input
                className={field}
                placeholder="Первая фраза, если она уже есть"
                value={title}
                maxLength={240}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            {!pilot && <details onToggle={(e) => setShowDiary(e.currentTarget.open)}>
              <summary className="mb-2 cursor-pointer text-sm text-brass">
                Выбрать из дневника и истории · {facts.length}
              </summary>
              {showDiary && <Diary chosen={facts.map((f) => f.id)} onSelect={toggle} />}
            </details>}
            {!!facts.length && (
              <div>
                {facts.map((f, i) => (
                  <button
                    key={f.id}
                    className="flex w-full items-center gap-2 border-b border-line py-2 text-left text-sm"
                    onClick={() => toggle(f)}
                  >
                    <span className="font-mono text-brass">{i + 1}</span>
                    <span className="grow truncate">{f.text || "Кадр"}</span>
                    <X size={16} />
                  </button>
                ))}
              </div>
            )}
            <label className="block text-sm">
              Что произошло?
              <textarea
                rows={4}
                className={field}
                value={notes}
                placeholder="Что было трудно? Что получилось? Что сделаешь завтра?"
                maxLength={6000}
                onChange={(e) => setNotes(e.target.value)}
              />
              <span className="block text-xs leading-5 text-ink-dim">
                Сохраним порядок записей, уберём повторы, сократим длинный текст. Проверь личные детали перед
                озвучкой.
              </span>
            </label>
            <label className="relative inline-block cursor-pointer text-sm text-brass focus-within:outline">
              Дополнить из TXT
              <input
                className="absolute inset-0 w-full cursor-pointer opacity-0"
                type="file"
                multiple
                accept=".txt,text/plain"
                onChange={(e) => {
                  void importNotes(Array.from(e.target.files || []));
                  e.target.value = "";
                }}
              />
            </label>
            </>)}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-medium">{fromVoice ? "1. Выбери кадры" : "Фото и видео"}</span>
                <span className="font-mono text-xs text-ink-dim">
                  {takes.length}/24 · {(total / 1048576).toFixed(1)} МБ
                </span>
              </div>
              <p className="text-xs leading-5 text-ink-dim">
                {fromVoice ? "Добавь короткие видео и фото в порядке рассказа. Звук клипов отключим." : "Добавь короткие подписи для подбора по смыслу. Звук клипов отключим."}
              </p>
              {takes.map((t, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Thumbnail take={t} />
                  <input
                    aria-label={"Подпись кадра " + (i + 1)}
                    className={field + " min-w-0"}
                    maxLength={80}
                    value={t.label}
                    onChange={(e) => setTakes(takes.map((v, j) => (i === j ? { ...v, label: e.target.value } : v)))}
                  />
                  <button
                    aria-label={"Убрать кадр " + (i + 1)}
                    className="p-2"
                    onClick={() => {
                      if (scenes.length && !confirm("Сбросить монтажный план и убрать кадр?")) return;
                      setScenes([]);
                      setTakes(takes.filter((_, j) => j !== i));
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
              <label className="relative flex cursor-pointer items-center justify-center gap-2 rounded-sm border border-dashed border-brass py-3 text-sm text-brass focus-within:outline">
                <Plus size={15} />
                Добавить кадры
                <input
                  className="absolute inset-0 w-full cursor-pointer opacity-0"
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                  onChange={(e) => {
                    add(
                      Array.from(e.target.files || [], (file) => ({
                        file,
                        label: file.name.replace(/\.[^.]+$/, "").slice(0, 80),
                      })),
                    );
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            {fromVoice && (
              <section className="space-y-3 border-t border-line pt-4">
                <h2 className="font-medium">2. Расскажи историю</h2>
                <Recorder file={voice} onChange={(file) => {setVoice(file); setSpeaker("record");}} onBusy={setRecording} story />
              </section>
            )}
            <PrimaryButton className="w-full" disabled={recording || active} onClick={fromVoice ? spokenPlan : plan}>
              {fromVoice ? "Собрать сценарий по голосу" :
              scenes.length ? "Пересобрать сценарий" : "Собрать сценарий"}
            </PrimaryButton>
            <p className="text-xs text-ink-dim">
              До 150 МБ вместе с аудио. Монтаж на твоём ПК. Ничего не публикуется.
            </p>
            {!takes.length && !voice && !facts.length && !title && !notes && (
              <button
                onClick={sample}
                className="flex w-full items-center gap-3 rounded-md border border-line bg-panel p-2 text-left"
              >
                <span className="flex h-20 w-[92px] shrink-0 gap-0.5 overflow-hidden rounded-sm" aria-hidden="true">
                  {["0% 100%", "66.66% 100%"].map((p) => (
                    <span
                      key={p}
                      className="grow"
                      style={{
                        backgroundImage: "url(/reel-180.png)",
                        backgroundSize: "400% 200%",
                        backgroundPosition: p,
                      }}
                    />
                  ))}
                </span>
                <span className="grow">
                  <span className="block text-xs text-brass">Попробовать на примере</span>
                  <strong className="mt-1 block text-[16px] text-ink">180 дней. День первый</strong>
                  <span className="text-xs text-ink-dim">17 сцен · 48 секунд</span>
                </span>
                <ChevronRight size={16} />
              </button>
            )}
          </>
        )}
        {step === 1 && (
          <>
            <div className="flex items-center justify-between">
              <GhostButton
                disabled={recording}
                onClick={() => {
                  if (demo) {
                    setTakes([]);
                    setScenes([]);
                    setDemo(false);
                    setVoice(undefined);
                    setMusic(undefined);
                    setBed("auto");
                    setSpeaker("Pavel");
                  }
                  move(0);
                }}
              >
                {demo ? "Свои материалы" : "Изменить материалы"}
              </GhostButton>
              <span className="font-mono text-xs text-ink-dim">{words}/160 слов</span>
            </div>
            {demo && (
              <p className="text-sm text-ink-dim">
                Вымышленная история с иллюстрациями. Для личной версии выбери свои материалы.
              </p>
            )}
            {!demo && omitted > 0 && (
              <p role="status" className="text-sm text-ink-dim">
                Для короткой версии пропущено фраз — {omitted}. Проверь смысл и добавь важное вручную.
              </p>
            )}
            {audio && <div className="space-y-1 text-sm text-ink-dim">
              <p>Сверь фразы с записью и исправь ошибки в титрах. Голос останется прежним.</p>
              {repeats && <p className="text-brass">Часть видео повторится. Чтобы избежать повторов, добавь ещё кадры.</p>}
            </div>}
            <details open>
              <summary className="mb-3 cursor-pointer text-sm font-medium">
                Монтажный план · {scenes.length} из 32
              </summary>
              <div className="space-y-3">
                {scenes.map((s, i) => (
                  <div key={i} className="flex items-start gap-2 border-b border-line pb-2">
                    <div className="space-y-2">
                      <Thumbnail take={takes[s.shot]} />
                      <div className="text-center font-mono text-xs text-brass">{String(i + 1).padStart(2, "0")}</div>
                    </div>
                    <div className="min-w-0 grow">
                      <div className="mb-1 text-xs text-ink-dim">
                        {i === 0 ? "Завязка" : i === scenes.length - 1 ? "Вывод" : "Событие"} ·{" "}
                        {s.source === "manual"
                          ? "вручную"
                          : s.source === "title"
                            ? "первая фраза"
                            : s.source === "notes"
                              ? "заметки"
                              : s.source === "demo"
                                ? "пример"
                                : s.source
                                  ? "запись " + (facts.findIndex((f) => f.id === s.source) + 1)
                                  : "добавлено"}
                      </div>
                      <textarea
                        rows={2}
                        className="block w-full resize-y rounded-sm bg-panel p-2 text-sm"
                        value={s.text}
                        aria-label={"Фраза " + (i + 1)}
                        maxLength={500}
                        onChange={(e) => change(i, { text: e.target.value })}
                      />
                      <div className="mt-1 flex items-center gap-1">
                        <select
                          aria-label={"Кадр " + (i + 1)}
                          className="min-w-0 flex-1 bg-base py-2 text-xs text-ink-dim"
                          value={s.shot}
                          onChange={(e) =>
                            change(i, {
                              shot: Number(e.target.value),
                              start: undefined,
                              end: undefined,
                              focus: undefined,
                            })
                          }
                        >
                          {takes.map((t, j) => (
                            <option value={j} key={j}>
                              {j + 1}. {t.label}
                            </option>
                          ))}
                        </select>
                        <button
                          disabled={!i}
                          aria-label={"Поднять фразу " + (i + 1)}
                          className="p-2 disabled:opacity-25"
                          onClick={() => {
                            const list = [...scenes];
                            list.splice(i - 1, 0, ...list.splice(i, 1));
                            setScenes(list);
                          }}
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          disabled={scenes.length === 1}
                          aria-label={"Удалить фразу " + (i + 1)}
                          className="p-2"
                          onClick={() => setScenes(scenes.filter((_, j) => i !== j))}
                        >
                          <X size={15} />
                        </button>
                      </div>
                      <Cut scene={s} takes={takes} index={i} update={(u) => change(i, u)} />
                    </div>
                  </div>
                ))}
                <GhostButton
                  className="w-full"
                  disabled={scenes.length >= 32}
                  onClick={() => setScenes([...scenes, { text: "", shot: scenes.length % takes.length }])}
                >
                  Добавить фразу
                </GhostButton>
              </div>
            </details>
            <label className="block text-sm">
              Озвучка
              <select
                className={field}
                disabled={recording}
                value={speaker}
                onChange={(e) => setSpeaker(e.target.value)}
              >
                <option value="Pavel">Павел · синтез</option>
                <option value="Irina">Ирина · синтез</option>
                <option value="record">Свой голос</option>
              </select>
            </label>
            {speaker === "record" && (
              <>
                <div className="max-h-60 overflow-y-auto rounded-md bg-panel p-3 text-[16px] text-ink leading-7">
                  {script}
                </div>
                <Recorder file={voice} onChange={setVoice} onBusy={setRecording} />
              </>
            )}
            <label className="block text-sm">
              Музыка
              <select className={field} value={bed} onChange={(e) => setBed(e.target.value)}>
                <option value="auto">Утро · инструментал</option>
                <option value="custom">Свой трек</option>
                <option value="none">Без музыки</option>
              </select>
            </label>
            {bed === "custom" && (
              <div>
                <input
                  className={picker}
                  type="file"
                  aria-label="Свой трек"
                  accept={soundTypes}
                  onChange={(e) => setMusic(e.target.files?.[0])}
                />
                {music && <p className="mt-1 truncate text-xs text-ink-dim">В монтаже — {music.name}</p>}
              </div>
            )}
            <label className="block text-sm">
              Подпись в студии
              <textarea
                className={field}
                maxLength={500}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              Сдвиг субтитров · {delay} мс
              <input
                className="block w-full accent-brass"
                type="range"
                min={-500}
                max={500}
                step={25}
                value={delay}
                onChange={(e) => setDelay(+e.target.value)}
              />
            </label>
            <label className="block text-sm">
              Размер MP4
              <select className={field} value={height} onChange={(e) => setHeight(+e.target.value as 1280 | 1920)}>
                <option value={1280}>720 × 1280</option>
                <option value={1920}>1080 × 1920</option>
              </select>
            </label>
            <PrimaryButton
              disabled={recording || active}
              className="flex w-full items-center justify-center gap-2"
              onClick={render}
            >
              <Film size={17} />
              Смонтировать Reels
            </PrimaryButton>
            <p className="text-xs text-ink-dim">9:16 · до 89 секунд · белые субтитры по одному слову</p>
          </>
        )}
        {step === 2 && output && (
          <>
            <video
              controls
              playsInline
              src={url || undefined}
              className="mx-auto max-h-[54dvh] max-w-full rounded-md bg-black"
              onTimeUpdate={(e) => {
                if (e.currentTarget.currentTime > 0.4) setViewed(true);
              }}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            />
            <p className="text-center font-mono text-xs text-ink-dim">
              {(height * 9) / 16} × {height} · {duration.toFixed(1)} с · {(output.size / 1048576).toFixed(1)} МБ
            </p>
            <div className="flex items-center justify-between">
              <GhostButton onClick={() => move(1)}>Править</GhostButton>
              <a className="px-3 py-2 text-sm text-brass underline" href={url} download="life-reel.mp4">
                Скачать MP4
              </a>
            </div>
            <SaveToPhone file={output} />
            {caption && <p className="whitespace-pre-wrap break-words text-sm">{caption}</p>}
            {pilot ? <p className="text-sm text-ink-dim">Сохрани MP4 на устройстве в течение 24 часов. Ролик виден только тебе.</p> : <><PrimaryButton className="w-full" disabled={!viewed} onClick={transfer}>
              Передать черновик в студию
            </PrimaryButton>
            <p className="text-xs leading-5 text-ink-dim">
              Сначала запусти просмотр этой версии. Доставка закрыта до проверки площадок.
            </p></>}
          </>
        )}
      </fieldset>
      {working && (
        <div role="status" className="sticky bottom-20 mt-3 rounded-md border border-brass bg-panel p-3 text-sm">
          {working}
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="pointer-events-none sticky bottom-20 mt-3 rounded-md border border-warn bg-panel p-3 text-sm text-orange-300"
        >
          {error}
        </p>
      )}
    </div>
  );
}
