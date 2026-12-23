"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Clapperboard, Download, FilePenLine } from "lucide-react";
import { Director } from "./Director";
import type { StoryCut, StoryExport } from "@nevidimka/db";
import { EmptyState, GhostButton, Panel, PrimaryButton } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/apiClient";
import { stageStoryForStudio } from "@/lib/storyToStudio";
import type { StoryBook } from "../api/story/book";

const movie = (id: string) => "/api/story/media/" + id + "?source=export";

export function SocialDraft({ text, filmId }: { text: string; filmId?: string }) {
  const router = useRouter();
  const [caption, setCaption] = useState(text.slice(0, 500));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function stage() {
    setBusy(true);
    setError("");
    try {
      let file: File | null = null;
      if (filmId) {
        const res = await fetch(movie(filmId));
        if (!res.ok || res.headers.get("content-type") !== "video/mp4") throw new Error();
        file = new File([await res.blob()], "my-story.mp4", { type: "video/mp4" });
      }
      await stageStoryForStudio(file, caption.trim());
      router.push("/studio");
    } catch {
      setError("Не удалось открыть студию. Проверьте сеть и повторите.");
      setBusy(false);
    }
  }

  return <details className="rounded-md border border-line bg-panel">
    <summary className="cursor-pointer p-4 text-sm font-medium text-brass">
      <FilePenLine size={16} className="mx-1 inline" /> Черновик для соцсетей
    </summary>
    <div className="space-y-3 px-4 pb-4">
      <p className="text-xs leading-relaxed text-ink-dim">Проверьте личные сведения{filmId ? " в кадре, звуке и подписи" : " в тексте"}. Публикация возможна только после подтверждения в студии.</p>
      <textarea className="w-full rounded-sm border border-line bg-base p-3 text-base" rows={6}
        aria-label="Текст для соцсетей" maxLength={500} value={caption} onChange={e => setCaption(e.target.value)} />
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs text-ink-dim">{caption.length}/500</span>
        <GhostButton disabled={busy || (!filmId && !caption.trim())} onClick={stage}>
          {busy ? "Переношу…" : filmId ? "С видео в студию" : "С текстом в студию"}
        </GhostButton>
      </div>
      {error && <p role="alert" className="text-sm text-brass">{error}</p>}
    </div>
  </details>;
}

function DocumentarySeries({book,reload}:{book:StoryBook;reload:()=>void}) {
  const {tracks,fingerprint}=book.series;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [watch,setWatch]=useState("");
  const pending=!!book.active || busy;
  if (!tracks.length) return null;
  async function start(direction:string){
    if(pending) return;
    setBusy(true);
    setError("");
    try {
      await apiFetch<StoryExport>("/api/story/exports", {method:"POST",body:JSON.stringify({
        kind:"documentary",date:book.end,action:"series",direction,fingerprint,
      })});
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось начать монтаж. Попробуйте ещё раз.");
      if (err instanceof ApiError && err.status===409) reload();
    } finally {setBusy(false);}
  }
  return <Panel className="space-y-3">
    <div className="flex items-center gap-2 text-sm text-brass"><Clapperboard size={17}/>Автомонтаж · 180 дней</div>
    <h2 className="text-2xl font-semibold">Фильмы по темам</h2>
    <p className="text-sm leading-relaxed text-ink-dim">Невидимка выберет цитаты, подберёт кадры, голос и музыку. Для эпизодов без фото может создать ИИ-иллюстрации. Обработка локальная. Фильмы останутся в личном архиве.</p>
    {tracks.map(({key,name,job})=>{
      const ready=job?.status==="ready";
      const selected=ready && watch===job.id;
      return <div key={key} className="space-y-2 border-t border-line pt-2">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 break-words">
            <div className="font-medium">{ready ? job.title || name : name}</div>
            {ready && job.title!==name && <div className="text-xs text-ink-dim">{name}</div>}
          </div>
          {ready ? <button className="min-h-11 shrink-0 text-sm text-brass" aria-expanded={selected}
            onClick={()=>setWatch(selected?"":job.id)}>{selected?"Скрыть":"Смотреть"}</button> :
            job?.status==="rendering" || job?.status==="queued" ?
              <span role="status" className="text-xs text-brass">{job.status==="queued"?"В очереди":"Монтируем…"}</span> :
              <GhostButton disabled={pending} onClick={()=>start(key)}>{job?.status==="failed"?"Повторить":"Собрать"}</GhostButton>}
        </div>
        {selected && <>
          <video className="mx-auto max-h-[62dvh] w-full rounded-sm bg-black" controls playsInline preload="metadata" src={movie(job.id)}/>
          {job.warnings?.map(w=><p key={w} role="status" className="text-xs text-brass">{w}</p>)}
          {job.skipped>0 && <p className="text-xs text-brass">Пропущено вложений — {job.skipped}</p>}
          <a className="flex min-h-11 items-center justify-center gap-2 text-sm text-brass" href={movie(job.id)}
            download={key+"-"+book.end+".mp4"}><Download size={16}/>Скачать MP4</a>
          <SocialDraft key={job.id} filmId={job.id} text={job.title||name}/>
        </>}
      </div>;
    })}
    {tracks.length>1 && tracks.some(t=>t.job?.status!=="ready") &&
      <PrimaryButton className="w-full" disabled={pending} onClick={()=>start("all")}>Собрать всю серию</PrimaryButton>}
    {pending && <p className="text-xs text-ink-dim" role="status">Фильмы собираются по очереди. Можно закрыть страницу.</p>}
    {error && <p className="text-sm text-brass" role="alert">{error}</p>}
  </Panel>;
}

export function Film({ book, kind, reload }: {
  book: StoryBook; kind: "month" | "documentary"; reload: () => void;
}) {
  const film = book[kind];
  const [cut, setCut] = useState<StoryCut | undefined>(film.cut);
  const [cached, setCached] = useState<StoryExport>();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unplayableId, setUnplayableId] = useState("");
  const ready = cached ?? (film.job?.status === "ready" ? film.job : null);
  const active = book.active;
  const request = { kind, date: book.end, fingerprint: film.fingerprint };
  const invalid = !cut?.edits.length || cut.edits.some(edit =>
    !edit.text.trim() || edit.text.length > 120 || edit.start < 0 || edit.start > 3600 || !Number.isInteger(edit.start));
  const draft = [film.title, cut?.edits[0]?.text, (cut?.edits.length ?? 0) > 1 && cut?.edits.at(-1)?.text]
    .filter(Boolean).join("\n");
  const date = (d: string) => d.split("-").reverse().join(".");

  async function render() {
    setError("");
    setBusy(true);
    try {
      const job = await apiFetch<StoryExport>("/api/story/exports", { method: "POST",
        body: JSON.stringify({ ...request, action: "render", cut }) });
      setCached(job.status === "ready" ? job : undefined);
      setEditing(false);
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось начать монтаж. Проверьте сеть.");
      if (err instanceof ApiError && err.status === 409) reload();
    } finally { setBusy(false); }
  }

  return <>
    {kind==="documentary" && <DocumentarySeries book={book} reload={reload}/>}
    <Panel className="space-y-4">
      <div className="flex items-center gap-2 font-mono text-xs text-brass">
        <Clapperboard size={18} />{date(film.start)} — {date(film.end)}
      </div>
      <h2 className="text-2xl font-semibold leading-tight tracking-tight">{film.title}</h2>
      {!film.days ? <EmptyState title="Пока нет материала для фильма" hint="Добавьте запись или выберите другую дату окончания." /> : <>
        <p className="text-sm leading-relaxed text-ink-dim">Дней с материалами — {film.days}. В сценарии {cut?.edits.length} сцен. Длительность зависит от речи. В фильм попадут короткие отрывки записей.</p>
        {ready && !editing ? <>
          <video className="mx-auto aspect-[9/16] max-h-[60dvh] w-full rounded-sm bg-black" playsInline controls
            preload="metadata" src={movie(ready.id)} onError={() => setUnplayableId(ready.id)}
            onCanPlay={() => setUnplayableId("")} />
          {unplayableId === ready.id && <p role="alert" className="text-sm text-brass">
            Не удалось воспроизвести видео. Скачайте MP4 и проверьте его в плеере с поддержкой H.264.
          </p>}
          {ready.skipped > 0 && <p className="text-sm text-brass">Пропущено файлов — {ready.skipped}. Проверьте время начала фрагмента и доступность файла.</p>}
          {ready.warnings?.map(text => <p className="text-sm text-brass" key={text}>{text}</p>)}
          <a className="flex items-center justify-center gap-2 rounded-sm border border-line py-3 text-sm"
            href={movie(ready.id)} download={kind + "-" + book.end + ".mp4"}><Download size={16} />Скачать MP4</a>
          <GhostButton className="w-full" onClick={() => setEditing(true)}>Изменить монтаж</GhostButton>
        </> : <>
          {cut && <Director cut={cut} setCut={setCut} scenes={film.scenes} request={request}
            disabled={busy || !!active} />}
          {film.job?.status === "failed" && <p role="alert" className="text-sm text-brass">Монтаж не завершился. Можно попробовать снова.</p>}
          {active && <p role="status" className="text-sm text-brass">
            {active.fingerprint.startsWith(film.fingerprint)
              ? active.status === "queued" ? "Ролик в очереди. Можно закрыть страницу." : "Собираем фильм. Страница обновится сама."
              : "Уже идёт другой монтаж. Дождитесь его завершения."}
          </p>}
          {invalid && <p className="text-sm text-brass">Проверьте текст и время начала каждой сцены.</p>}
          <PrimaryButton className="w-full" disabled={!!active || busy || invalid} onClick={render}>
            {busy ? "Подготовка…" : kind === "month" ? "Собрать ролик месяца" : "Собрать фильм за 180 дней"}
          </PrimaryButton>
          <p className="text-xs leading-relaxed text-ink-dim">Для личного просмотра. Публикации и отправки не произойдёт.</p>
        </>}
        {error && <p role="alert" className="text-sm text-brass">{error}</p>}
        {editing && <button disabled={busy} className="w-full py-2 text-sm text-ink-dim"
          onClick={() => { setEditing(false); setCut(cached?.cut ?? film.cut); }}>Назад к фильму</button>}
      </>}
      {film.previous && <details>
        <summary className="cursor-pointer text-sm text-ink-dim">Предыдущая версия</summary>
        <video className="mt-2 max-h-72 w-full" controls playsInline preload="none" src={movie(film.previous.id)} />
        <a href={movie(film.previous.id)} download={kind + "-previous.mp4"} className="text-sm text-brass">Скачать предыдущую версию</a>
      </details>}
    </Panel>
    {film.days > 0 && !editing && <SocialDraft key={ready?.id ?? draft} text={draft} filmId={ready?.id} />}
  </>;
}
