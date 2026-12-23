import { useEffect, useState } from "react";
import { features } from "@/lib/features";
import { Camera, Flame, Heart, PartyPopper, Plus } from "lucide-react";
import { GhostButton, Panel, PrimaryButton } from "@/components/ui";
import { Confirm, field, link, quiet } from "./controls";
import type { CircleMember, ReportBook, ReportCommand, ReportReaction, RoomReport } from "@nevidimka/db";

type Interaction = Exclude<ReportCommand, { action: "publish" }>;
export type Save = (data: Interaction | FormData) => Promise<boolean>;
type Props = { roomId: string; me: CircleMember; members: CircleMember[]; save: Save };

const reactions = {
  support: { label: "Поддержать", Icon: Heart },
  clap: { label: "Браво", Icon: PartyPopper },
  fire: { label: "Огонь", Icon: Flame },
};

function Preview({ file }: { file: File }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  if (!src) return null;
  return file.type.startsWith("video/")
    ? <video src={src} className="max-h-60 w-full" controls playsInline preload="metadata" />
    : <img src={src} alt="Выбранное фото" className="max-h-60 w-full object-contain" />;
}

function Compose({ day, roomId, save, members }: {
  day: string; roomId: string; save: Save; members: CircleMember[];
}) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File>();
  const [problem, setProblem] = useState("");
  const [approved, setApproved] = useState("");
  const audience = members.map(m => m.id).sort().join(",");
  const names = members.filter(m => !m.me).map(m => m.nickname).join(", ");
  const consent = approved === audience;
  const [result, setResult] = useState("");
  function reset() {
    setOpen(false); setApproved(""); setResult(""); setFile(undefined); setProblem("");
  }
  if (!open) return <PrimaryButton className="flex w-full items-center justify-center gap-2" onClick={() => setOpen(true)}>
    <Plus size={17} />Добавить отчёт
  </PrimaryButton>;
  return <Panel>
    <form className="space-y-4 text-sm" onSubmit={async e => {
      e.preventDefault();
      if (!consent || !result.trim() || problem) return;
      const data = new FormData(e.currentTarget);
      data.set("roomId",roomId); data.set("day",day); data.set("consent","true");
      data.set("audience",audience);
      if (file) data.set("file",file);
      if (await save(data)) reset();
    }}>
      <label className="block">Что удалось сделать?
        <textarea className={field} name="result" rows={3} value={result} maxLength={1000} required
          placeholder="Прочитал две главы и составил конспект" onChange={e => setResult(e.target.value)} />
      </label>
      <label className="block">Комментарий · по желанию
        <textarea className={field} rows={2} name="note" maxLength={500} placeholder="Что было сложно, чем могут помочь друзья?" />
      </label>
      <label className="block cursor-pointer rounded-sm border border-dashed p-3 focus-within:border-brass">
        <span className="flex items-center gap-2 text-brass"><Camera size={17} />{file ? "Заменить файл" : "Прикрепить фото или видео"}</span>
        <span className={quiet}>{file ? file.name : "JPEG, PNG, MP4 или WebM до 20 МБ"}</span>
        <input type="file" accept="image/jpeg,image/png,video/mp4,video/webm"
          className="sr-only"
          onChange={e => {
            const f = e.target.files?.[0];
            const bad = f && (!f.size || f.size > 20 * 1024 * 1024 || !["image/jpeg","image/png","video/mp4","video/webm"].includes(f.type));
            setFile(bad ? undefined : f); setApproved("");
            setProblem(bad ? "Выбери JPEG, PNG, MP4 или WebM до 20 МБ." : "");
          }} />
      </label>
      {problem && <p role="alert">{problem}</p>}
      {file && <Preview file={file} />}
      {(file || problem) && <button type="button" className={link} onClick={e => {
        const input = e.currentTarget.form?.querySelector('input[type=file]') as HTMLInputElement;
        input.value = ""; setFile(undefined); setProblem(""); setApproved("");
      }}>Убрать файл</button>}
      <p className={quiet}>{names ? "Отчёт увидят " + names + "." : "Сейчас в комнате только ты."} Новые участники этот отчёт не увидят. Записи из дневника сюда не добавляются.</p>
      {approved && !consent && <p role="alert">Состав комнаты изменился. Проверь список ещё раз.</p>}
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={consent} onChange={e => setApproved(e.target.checked ? audience : "")}
          className="size-5 shrink-0 accent-brass" required />
        Показывать отчёт и вложение текущим участникам комнаты
      </label>
      <div className="flex flex-wrap gap-2">
        <PrimaryButton disabled={!consent || !result.trim() || !!problem}>Опубликовать</PrimaryButton>
        <GhostButton type="button" onClick={reset}>Отмена</GhostButton>
      </div>
    </form>
  </Panel>;
}

function Post({ roomId, post, me, members, save }: Props & { post: RoomReport }) {
  const [message, setMessage] = useState("");
  const name = (id: string) => members.find(m => m.id === id)?.nickname ?? "Участник";
  const file = "/api/circles/reports/media?roomId=" + roomId + "&reportId=" + post.id;
  const mine = me.id === post.memberId;
  const ids = { roomId, reportId: post.id };
  const ownReaction = post.reactions.find(r => r.memberId === me.id);
  return <Panel className="space-y-3 text-sm">
    <h4 className="font-medium text-brass">{name(post.memberId)}{mine && " · ты"}</h4>
    <p className="whitespace-pre-wrap leading-relaxed">{post.result}</p>
    {post.note && <p className="whitespace-pre-wrap border-l-2 border-brass-dim pl-3 leading-relaxed text-ink-dim">{post.note}</p>}
    {post.mime && (post.mime === "image/jpeg"
      ? <img loading="lazy" className="max-h-96 w-full rounded object-contain" src={file} alt="Фото результата" />
      : <video controls playsInline preload="metadata" src={file} className="max-h-96 w-full rounded" />)}
    <div className="flex gap-2">
      {(Object.keys(reactions) as ReportReaction[]).map(kind => {
        const { Icon,label } = reactions[kind];
        const count = post.reactions.filter(r => r.kind === kind).length;
        if (mine && !count) return null;
        return <button key={kind} aria-label={label + " · " + count} disabled={mine} aria-pressed={ownReaction?.kind === kind}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded border text-ink-dim aria-pressed:border-brass aria-pressed:text-brass"
          onClick={() => save({ ...ids,action:"react",kind:ownReaction?.kind === kind ? null : kind })}>
          <Icon size={17} />{count}
        </button>;
      })}
    </div>
    {post.reactions.length > 0 && <p className={quiet}>Поддержали {post.reactions.map(r => name(r.memberId)).join(", ")}</p>}
    {post.comments.map(c => <div key={c.id} className="border-t border-line pt-3">
      <p className="font-medium">{name(c.memberId)}</p><p className="whitespace-pre-wrap">{c.message}</p>
      {(c.memberId === me.id || mine || me.owner) && <Confirm label="Убрать комментарий" hint="Комментарий исчезнет у всех."
        onConfirm={() => save({ ...ids,action:"removeComment",commentId:c.id,confirmed:true })} />}
    </div>)}
    {post.comments.length < 50 && <form onSubmit={async e => {
      e.preventDefault();
      if (message.trim() && await save({ ...ids,action:"comment",message })) setMessage("");
    }}>
      <label className="block text-xs text-ink-dim">Комментарий для комнаты
        <textarea className={field} value={message} rows={2} maxLength={500} required placeholder="Напиши пару слов поддержки"
          onChange={e => setMessage(e.target.value)} />
      </label>
      {message.trim() && <PrimaryButton className="mt-2">Отправить</PrimaryButton>}
    </form>}
    {(mine || me.owner) && <Confirm label={mine ? "Отозвать отчёт" : "Удалить отчёт"}
      hint="Фото или видео, реакции и обсуждение исчезнут вместе с отчётом. Шаги сохранятся."
      onConfirm={() => save({ ...ids,action:"withdraw",confirmed:true })} />}
  </Panel>;
}

const taskLabels = new Map([["prepare","Подготовить публикацию"],["retry","Избежать дублей"],["check","Проверить частичную доставку"]]);

export function ReportFeed({ book, day, ...props }: Props & { book: ReportBook; day: string }) {
  const { me, members } = props;
  const posted = book.reports.some(r => r.memberId === me.id);
  const rows = book.days.filter(row => row.day === day);
  return <div className="space-y-4">
    <div className="divide-y divide-line text-sm">
      {members.map(m => {
        const row = rows.find(r => r.memberId === m.id);
        const tasks = book.tasks.filter(t => t.memberId === m.id);
        return <div key={m.id} className="py-2">
          <div className="flex items-baseline justify-between gap-3">
            <span>{m.nickname}{m.me && " · ты"}</span>
            <span className="shrink-0 text-xs text-ink-dim">{row?.posted ? "Есть отчёт · " : ""}{row ? "Шагов " + row.steps : "Нет записей"}</span>
          </div>
          {tasks.map((t,i) => <p key={i} className={quiet}>
            {t.title && t.lesson ? (features.education ? taskLabels.get(t.title) : "Архивное задание") : t.title ?? "Снятое задание"} × {t.steps}
          </p>)}
        </div>;
      })}
    </div>
    {!posted && day >= book.since && <Compose day={day} roomId={props.roomId} save={props.save} members={members} />}
    {!book.reports.length && <p className={quiet}>За этот день нет видимых отчётов.</p>}
    {book.reports.map(post => <Post key={post.id} {...props} post={post} />)}
  </div>;
}
