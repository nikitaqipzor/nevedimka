import { useState } from "react";
import Link from "next/link";
import { features } from "@/lib/features";
import { BookOpen, Check, Gift, Leaf, Plus, Star, Target, Trophy, UsersRound } from "lucide-react";
import { GhostButton, Panel, PrimaryButton } from "@/components/ui";
import type { CircleActivity, CircleGift, CircleLesson } from "@nevidimka/db";
import { Confirm, field, link, quiet, type RoomProps } from "./controls";

const kinds = { goal: "Общая цель", pair: "Испытание на двоих", lesson: "Совместный урок" };
const icons = { goal: Target, pair: UsersRound, lesson: BookOpen };
const lessons = {
  prepare: "1. Подготовить публикацию",
  retry: "2. Избежать дублей",
  check: "3. Проверить частичную доставку",
};
const gifts = {
  star: { name: "Звезда", Icon: Star },
  leaf: { name: "Росток", Icon: Leaf },
  cup: { name: "Кубок", Icon: Trophy },
};

function NewActivity({ room, run, cancel }: RoomProps & { cancel: () => void }) {
  const [kind, setKind] = useState<CircleActivity["kind"]>("goal");
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("5");
  const [memberId, setMember] = useState("");
  const [lesson, setLesson] = useState<CircleLesson>("prepare");
  const roomId = room.id;
  const other = room.members.filter(m => !m.me);
  return <Panel>
    <form className="space-y-4 text-sm" onSubmit={async e => {
      e.preventDefault();
      const start = { action: "start", roomId } as const;
      const task = { ...start, title, target: Number(target) };
      const ok = await run(kind === "lesson" ? { ...start, kind, lesson }
        : kind === "pair" ? { ...task, kind, memberId } : { ...task, kind });
      if (ok) cancel();
    }}>
      <label className="block">Что предложить друзьям
        <select className={field} value={kind} onChange={e => setKind(e.target.value as typeof kind)}>
          {Object.entries(kinds).filter(([k]) => features.education || k !== "lesson")
            .map(([k, name]) => <option key={k} value={k}>{name}</option>)}
        </select>
      </label>
      {kind === "lesson" ? <fieldset className="min-w-0">
        <legend>Урок студии</legend>
        {(Object.keys(lessons) as CircleLesson[]).map(key =>
          <label key={key} className="flex min-h-11 items-center gap-3 py-2">
            <input type="radio" className="size-4 shrink-0 accent-brass" name="lesson"
              checked={key === lesson} onChange={() => setLesson(key)} />
            {lessons[key]}
          </label>)}
        <span className={quiet}>Каждый проходит урок у себя и отмечает результат в комнате. Ответы остаются личными.</span>
      </fieldset> : <>
        {kind === "pair" && (other.length ? <label className="block">Напарник
          <select className={field} value={memberId} required onChange={e => setMember(e.target.value)}>
            <option value="">Выбери участника</option>
            {other.map(m => <option key={m.id} value={m.id}>{m.nickname}</option>)}
          </select>
          <span className={quiet}>Комната увидит предложение. Испытание начнётся после согласия напарника.</span>
        </label> : <p className={quiet}>Сначала пригласи друга на вкладке «Доступ».</p>)}
        <label className="block">Что считаем одним шагом
          <input className={field} value={title} required maxLength={80} placeholder="Прочитать главу"
            onChange={e => setTitle(e.target.value)} />
        </label>
        <label className="block">{kind === "pair" ? "Шагов для каждого" : "Шагов на всех"} · от 1 до 100
          <input className={field} required type="number" inputMode="numeric" min={1} max={100} step={1}
            value={target} onChange={e => setTarget(e.target.value)} />
        </label>
      </>}
      <div className="flex flex-wrap gap-2">
        <PrimaryButton disabled={kind !== "lesson" && !title.trim() || kind === "pair" && !other.some(m => m.id === memberId)}>
          {kind === "pair" ? "Предложить" : "Добавить"}
        </PrimaryButton>
        <GhostButton type="button" onClick={cancel}>Отмена</GhostButton>
      </div>
    </form>
  </Panel>;
}

function Activity({ room, me, run, item }: RoomProps & { item: CircleActivity }) {
  const [giving, setGiving] = useState("");
  const { kind, target, authorId, partnerId, progress } = item;
  const Icon = icons[kind];
  const ids = { roomId: room.id, activityId: item.id };
  const pair = kind === "pair";
  const lesson = kind === "lesson";
  const waiting = pair && !item.accepted;
  const involved = me.id === partnerId || me.id === authorId;
  const participants = room.members.filter(m => !pair || m.id === authorId || m.id === partnerId);
  const name = (id: string) => room.members.find(m => m.id === id)?.nickname;
  const steps = (id: string) => progress.find(p => p.memberId === id)?.steps ?? 0;
  const total = progress.reduce((sum,p) => sum + p.steps, 0);
  const max = kind === "goal" ? target : participants.length * target;
  const done = total >= max;
  const canStep = !waiting && !done && steps(me.id) < target && (!pair || involved);
  return <Panel className="space-y-3">
    <div className="flex items-center gap-2 text-xs text-brass">
      <Icon size={16} />{kinds[kind]}
      {done && <span className="ml-auto inline-flex items-center gap-1"><Check size={15} />Готово</span>}
    </div>
    <div>
      <h3 className="font-medium">{lesson ? lessons[item.title as CircleLesson] : item.title}</h3>
      <p className={quiet}>{name(authorId)}{partnerId && " + " + name(partnerId)}{pair && ` · по ${target} на каждого`}</p>
    </div>
    {waiting ? <>
      <p className="text-sm text-ink-dim">{partnerId === me.id ? "Тебя приглашают в пару." : "Ждём ответа напарника."}</p>
      {partnerId === me.id && <PrimaryButton onClick={() => run({ ...ids, action: "accept" })}>Принять испытание</PrimaryButton>}
    </> : <>
      <div>
        <p className="mb-2 flex justify-between text-sm">{lesson ? "Прошли урок" : "Выполнено шагов"}
          <span className="font-mono text-brass">{total} / {max}</span>
        </p>
        <div role="progressbar" aria-label="Прогресс" aria-valuemin={0} aria-valuemax={max} aria-valuenow={total}
          className="h-1.5 overflow-hidden rounded bg-panel-raised">
          <div className="h-full bg-brass transition-[width]" style={{ width: (100 * total / max) + "%" }} />
        </div>
      </div>
      {lesson && <div>
        <Link className={link} href="/learn"><BookOpen size={16} />Открыть обучение</Link>
        <p className={quiet}>Выбери урок {lessons[item.title as CircleLesson]?.[0]} в студии. После практики вернись и отметь результат.</p>
      </div>}
      <ul className="divide-y divide-line">
        {participants.map(m => {
          const count = steps(m.id);
          const received = features.game ? item.gifts.filter(g => g.recipientId === m.id) : [];
          const eligible = features.game && (lesson || done) && count > 0 && !m.me && !received.some(g => g.senderId === me.id);
          return <li key={m.id} className="py-2 text-sm">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1">{m.nickname}{m.me && " · ты"}</span>
              <span className="text-ink-dim">{lesson ? (count ? "Готово" : "В пути") : count + (pair ? " / " + target : "")}</span>
              {eligible && <button aria-label={`Подарок для ${m.nickname}`} className={link} aria-expanded={giving === m.id}
                onClick={() => setGiving(giving === m.id ? "" : m.id)}><Gift size={16} />Подарок</button>}
            </div>
            {received.map(g => {
              const { Icon: Award, name: label } = gifts[g.gift];
              return <p key={g.senderId} className="mt-1 flex items-center gap-2 text-xs text-ink-dim">
                <Award size={14} className="shrink-0 text-brass" />{name(g.senderId)} дарит {label.toLowerCase()}
              </p>;
            })}
            {eligible && giving === m.id && <div className="grid grid-cols-3 gap-1 pt-2">
              {(Object.keys(gifts) as CircleGift[]).map(key => {
                const { Icon: Award, name: label } = gifts[key];
                return <button key={key} className="flex flex-col items-center gap-1 rounded border py-2 text-xs"
                  onClick={() => run({ ...ids, action: "gift", memberId: m.id, gift: key })}>
                  <Award className="text-brass" size={16} />{label}
                </button>;
              })}
            </div>}
          </li>;
        })}
      </ul>
      {canStep && <>
        <PrimaryButton className="w-full" onClick={() => run({ ...ids, action: "step" })}>
          {lesson ? "Я прошёл урок" : "Отметить мой шаг"}
        </PrimaryButton>
        <p className={quiet}>Дату шага увидят участники в календаре комнаты.</p>
      </>}
    </>}
    {(room.owner || involved) && <Confirm label={waiting && partnerId === me.id ? "Отклонить" : "Убрать задание"}
      hint={waiting ? "Убрать предложение из комнаты?" : "Задание и подарки исчезнут. Число шагов по дням останется в календаре без названия задания."}
      onConfirm={() => run({ ...ids, action: "discard", confirmed: true })} />}
  </Panel>;
}

export function Activities(props: RoomProps) {
  const [adding, setAdding] = useState(false);
  const tasks = props.room.activities;
  return <div className="space-y-4">
    {adding ? <NewActivity {...props} cancel={() => setAdding(false)} /> : <>
      {!tasks.length && <div className="space-y-2">
        <h2 className="text-lg">С чего начнёте?</h2>
        <p className="text-sm leading-relaxed text-ink-dim">
          Предложи общую цель или задание на двоих. Отмечайте шаги и следите за прогрессом в отчётах.
        </p>
      </div>}
      {tasks.length < 24 ? <PrimaryButton onClick={() => setAdding(true)} className="flex w-full items-center justify-center gap-2">
        <Plus size={16} />Добавить задание
      </PrimaryButton> : <p className={quiet}>Чтобы добавить новое задание, убери одно из текущих.</p>}
    </>}
    {tasks.map(item => <Activity key={item.id} {...props} item={item} />)}
  </div>;
}
