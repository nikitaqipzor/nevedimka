"use client";

import Link from "next/link";
import { redirect } from "next/navigation";
import { features } from "@/lib/features";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { Eyebrow, Panel, PrimaryButton } from "@/components/ui";

const lessons = [
  {
    title: "Подготовить публикацию",
    body: "Студия собирает в один запрос файл, подпись и список площадок. Когда ты нажимаешь «Опубликовать», сервер проверяет запрос и создаёт задания. Ответ 202 означает, что сервер принял работу. О результате каждой отправки сообщит её статус.",
    question: "Сервер вернул 202. Что уже известно?",
    options: ["Пост виден подписчикам", "Запрос принят в обработку"], correct: 1,
    explain: "Для подтверждения публикации дождись статуса «Опубликовано» у каждой площадки.",
    task: "Придумай подпись к фото своего результата. Укажи, куда его можно отправить и что стоит убрать перед публикацией.",
    source: "HTTP POST", path: "Web/HTTP/Reference/Methods/POST",
  },
  {
    title: "Избежать дублей",
    body: "Ответ сервера может потеряться после сохранения запроса. Новый POST способен создать ещё один пост. Поэтому студия присваивает загрузке идентификатор. Для одного файла с той же подписью и площадками повторный запрос с прежним идентификатором возвращает уже принятый результат.",
    question: "Связь оборвалась после нажатия. Что делать?",
    options: ["Проверить историю и повторить тот же запрос при необходимости", "Создать новую загрузку"], correct: 0,
    explain: "Новая загрузка получит другой идентификатор. Защита от дублей действует в рамках одного запроса.",
    task: "Опиши два возможных исхода обрыва соединения и как проверить каждый из них.",
    source: "Идемпотентность", path: "Glossary/Idempotent",
  },
  {
    title: "Проверить частичную доставку",
    body: "У каждой площадки собственный результат. Например, Telegram уже принял ролик, Instagram отклонил файл, а Threads не ответил вовремя. Для Threads статус «Требует сверки» означает, что публикация могла состояться. Сначала открой профиль и проверь его.",
    question: "Что делать с подтверждённым постом в Telegram?",
    options: ["Отправить повторно во все сети", "Оставить его и проверить остальные сети"], correct: 1,
    explain: "Успешная доставка не требует повтора. Повторная отправка без сверки может создать копию.",
    task: "Составь план действий для трёх статусов из примера. Объясни, где повторная отправка опасна.",
    source: "Идемпотентность", path: "Glossary/Idempotent",
  },
];

export default function LearnPage() {
  if (!features.education) redirect("/more");
  return <Lessons />;
}

function Lessons() {
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState<number>();
  const [notes, setNotes] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lesson = lessons[step];
  const marker = (title:string) => "Практика · " + title + "\n";
  const saved = (title:string) => notes.find(n => n.startsWith(marker(title)));
  const result = saved(lesson.title);
  useEffect(() => {
    apiFetch<{ideas:{text:string}[]}>("/api/ideas")
      .then(({ideas}) => setNotes(old => [...old,...ideas.map(i=>i.text)]))
      .catch(()=>setError("Не удалось загрузить сохранённые практики. Обнови страницу."));
  }, []);
  function open(index:number) {
    setStep(index); setDraft(""); setAnswer(undefined);
  }
  async function save() {
    if (busy || !draft.trim() || result) return;
    const text = marker(lesson.title) + draft.trim();
    setBusy(true); setError("");
    try {
      await apiFetch("/api/ideas", {method:"POST",body:JSON.stringify({text})});
      setNotes(old=>[text,...old]);
    } catch { setError("Не удалось сохранить. Проверь идеи перед повтором."); }
    finally { setBusy(false); }
  }
  return <main className="space-y-4 px-5 pt-6">
    <Eyebrow>Обучение · Студия</Eyebrow>
    <h1 className="text-xl text-ink">От файла до публикации</h1>
    <p className="text-sm text-ink-dim">Практик в идеях: {lessons.filter(l=>saved(l.title)).length} из {lessons.length}</p>
    <div className="flex gap-2">{lessons.map((l,i)=><button key={l.title} disabled={busy}
      className={i===step?"rounded bg-brass px-4 py-2 text-base":"rounded border border-line px-4 py-2 text-ink"}
      aria-current={step===i?"step":undefined} onClick={()=>open(i)}>{i+1}{saved(l.title)?" ✓":""}</button>)}</div>
    <Panel className="space-y-4 text-sm leading-relaxed text-ink">
      <h2 className="text-lg">{lesson.title}</h2>
      <p>{lesson.body}</p>
      <a className="block text-brass underline" target="_blank" rel="noreferrer" href={"https://developer.mozilla.org/ru/docs/"+lesson.path}>MDN · {lesson.source}</a>
      <p>{lesson.question}</p>
      {lesson.options.map((o,i)=><button key={o} disabled={busy} aria-pressed={answer===i} className="block w-full rounded border border-line p-3 text-left aria-pressed:border-brass" onClick={()=>setAnswer(i)}>{o}</button>)}
      {answer!==undefined && <p role="status">{answer===lesson.correct?"Верно. ":"Попробуй ещё раз. "}{lesson.explain}</p>}
      {(answer===lesson.correct || result) && <>
        <p>{lesson.task}</p>
        {result ? <p className="whitespace-pre-wrap break-words text-brass">{result}</p> : <>
          <textarea aria-label="Ответ на практику" value={draft} disabled={busy} maxLength={400} rows={4} className="w-full rounded bg-panel-raised p-3" onChange={e=>setDraft(e.target.value)}/>
          <PrimaryButton disabled={busy||!draft.trim()} onClick={save}>Сохранить практику в идеях</PrimaryButton>
        </>}
      </>}
      {error && <p role="alert">{error}</p>}
      {result && (step+1<lessons.length ? <PrimaryButton onClick={()=>open(step+1)}>Следующий урок</PrimaryButton> : <Link href="/studio" className="block text-brass">Перейти в студию</Link>)}
    </Panel>
    <Link className="block text-sm text-brass" href={"/mentor?lesson="+encodeURIComponent(lesson.title)}>Разобрать тему с AI-наставником →</Link>
    <Link className="block text-sm text-brass" href="/circles">Учиться вместе с друзьями →</Link>
  </main>;
}
