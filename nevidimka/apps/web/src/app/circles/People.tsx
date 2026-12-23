import { useState } from "react";
import { Copy, DoorOpen, LockKeyhole, UserRound } from "lucide-react";
import { GhostButton, Panel, PrimaryButton } from "@/components/ui";
import { Avatar, avatars, RoomScene } from "./RoomScene";
import { Confirm, field, link, quiet, type RoomProps } from "./controls";
import type { CircleAvatar } from "@nevidimka/db";

function localTime(at: string) {
  return new Date(at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function Access({ room, me, run, code }: RoomProps & { code?: string }) {
  const [copied, setCopied] = useState("");
  const roomId = room.id;
  return <div className="space-y-4">
    {room.owner && <Panel className="space-y-3">
      <h2 className="text-base font-medium text-ink">Пригласить друга</h2>
      <p className={quiet}>Одноразовый код действует сутки. Передай его лично. Вступить сможет тот, кто использует код первым.</p>
      {room.expiresAt && <>
        <p className="text-sm">Код действует до {localTime(room.expiresAt)}</p>
        {code ? <>
          <label className="block text-xs text-ink-dim">Код приглашения
            <textarea readOnly autoComplete="off" spellCheck={false} value={code} rows={2} className={field + " resize-none break-all font-mono"}
              onFocus={e => e.target.select()} />
          </label>
          <button className={link} onClick={async () => {
            try { await navigator.clipboard.writeText(code); setCopied("Код скопирован"); }
            catch { setCopied("Выдели код и скопируй вручную."); }
          }}><Copy size={16} />Скопировать код</button>
          {copied && <p className={quiet} role="status">{copied}</p>}
        </> : <p className={quiet}>Сам код виден один раз. Если он потерян, выпусти новый.</p>}
        <GhostButton className="w-full" onClick={() => run({ action: "revoke", roomId })}>Отозвать код</GhostButton>
      </>}
      {room.count < 8 ? <PrimaryButton className="w-full" onClick={() => run({ action: "invite", roomId })}>
        {room.expiresAt ? "Заменить код" : "Получить код"}
      </PrimaryButton> : <p className={quiet}>В комнате нет свободных мест.</p>}
    </Panel>}
    <section>
      <h2 className="mb-2 font-medium">Доступ к комнате</h2>
      <p className={quiet}>Только владелец может выдавать коды и исключать участников. Новые участники увидят все текущие задания.</p>
      <ul className="mt-2 divide-y divide-line">
        {room.members.map(m => <li key={m.id} className="py-2 text-sm">
          <p>{m.nickname}{m.id === me.id && " · ты"}{m.owner && " · владелец"}</p>
          {room.owner && !m.me && <Confirm label="Исключить" hint={`Закрыть доступ для «${m.nickname}»? Код будет отозван. Исчезнут задания и испытания участника, его отчёты с файлами, комментарии, реакции, отметки, визиты и подарки.`}
            onConfirm={() => run({ action: "remove", roomId, memberId: m.id, confirmed: true })} />}
        </li>)}
      </ul>
    </section>
    <div className="border-t border-line">
      {room.owner ? <Confirm label="Закрыть комнату" hint="Все потеряют доступ. Комната, задания, отчёты с файлами, обсуждения и подарки исчезнут без возможности восстановления."
        onConfirm={() => run({ action: "close", roomId, confirmed: true })} />
      : <Confirm label="Выйти из комнаты" hint="Твои задания, испытания, отчёты с файлами, комментарии, реакции, отметки, визиты и подарки исчезнут. При новом входе старые отчёты друзей будут недоступны."
        onConfirm={() => run({ action: "leave", roomId, confirmed: true })} />}
    </div>
  </div>;
}

export function People({ room, me, run }: RoomProps) {
  const [visiting, setVisiting] = useState("");
  const roomId = room.id;
  const guests = room.visits.filter(v => v.hostId === me.id);
  return <div className="space-y-5">
    <Panel className="space-y-3">
      <h2 className="font-medium">{me.nickname} · мой персонаж</h2>
      <p className={quiet}>{me.avatar ? "Участники могут заглянуть в гости. При закрытии визитов список гостей очистится."
        : "Визиты закрыты. Выбери персонажа, чтобы открыть их только в этой комнате."}</p>
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(avatars) as CircleAvatar[]).map(kind =>
          <button key={kind} aria-label={avatars[kind]} aria-pressed={kind === me.avatar}
            className="flex flex-col items-center rounded-sm border bg-base py-2 text-sm aria-pressed:border-brass"
            onClick={() => run({ action: "avatar", roomId, avatar: kind })}>
            <Avatar kind={kind} />{avatars[kind]}
          </button>)}
      </div>
      {me.avatar && <>
        <GhostButton className="w-full" onClick={() => run({ action: "avatar", roomId, avatar: null })}>Закрыть визиты</GhostButton>
        <p className={quiet}>{guests.length ? "Последние гости" : "Гостей пока нет"}</p>
        {guests.map(v => <p className="text-sm" key={v.visitorId}>
          {room.members.find(m => m.id === v.visitorId)?.nickname} · {localTime(v.at)}
        </p>)}
      </>}
    </Panel>
    <section>
      <h2 className="font-medium">Зайти в гости</h2>
      <p className={quiet}>Хозяин увидит твой псевдоним и время визита.</p>
      {room.count === 1 && <p className="mt-3 text-sm">Пригласи друзей на вкладке «Доступ».</p>}
      {room.members.filter(m => !m.me).map(m => {
        const last = room.visits.find(v => v.hostId === m.id);
        const gifts = room.activities.flatMap(a => a.gifts).filter(g => g.recipientId === m.id).length;
        return <div key={m.id} className="mt-3 border-t border-line pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {m.avatar ? <Avatar kind={m.avatar} /> : <UserRound size={24} className="text-ink-dim" />}
            <div className="min-w-0 flex-1 text-sm">{m.nickname}
              <p className={quiet}>{m.avatar ? avatars[m.avatar] : "Визиты закрыты"}</p></div>
            {m.avatar ? <button className={link} onClick={async () => {
              if (await run({ action: "visit", roomId, memberId: m.id })) setVisiting(m.id);
            }}><DoorOpen size={16} />В гости</button> : <LockKeyhole size={16} className="text-ink-dim" />}
          </div>
          {visiting === m.id && m.avatar && last && <div className="mt-2 space-y-2 rounded-md bg-panel-raised p-3 text-sm" role="status">
            <RoomScene members={[m]} />
            <p>{avatars[m.avatar]} встречает тебя у окна. Визит записан.</p>
            <p className={quiet}>Шагов в комнате — {room.activities.reduce((n,a) => n + (a.progress.find(p => p.memberId === m.id)?.steps ?? 0),0)} · Подарков — {gifts}</p>
            <button className={link} onClick={() => setVisiting("")}>Вернуться</button>
          </div>}
        </div>;
      })}
    </section>
  </div>;
}
