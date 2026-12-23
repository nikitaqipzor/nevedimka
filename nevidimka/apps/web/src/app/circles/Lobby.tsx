import { useState } from "react";
import { ChevronRight, KeyRound, LockKeyhole, Plus } from "lucide-react";
import type { CircleReply } from "@nevidimka/db";
import { GhostButton, Panel, PrimaryButton } from "@/components/ui";
import { field, quiet, type Run } from "./controls";
import { RoomScene } from "./RoomScene";
import { features } from "@/lib/features";

export function Lobby({ data, open, run }: { data: CircleReply; open: (id: string) => void; run: Run }) {
  const [mode, setMode] = useState<"create" | "join" | null>(null);
  const [title, setTitle] = useState("");
  const [nickname, setNickname] = useState("");
  const [code, setCode] = useState("");
  const [checkedCode, setCheckedCode] = useState("");
  const [consent, setConsent] = useState(false);
  const preview = checkedCode && code === checkedCode ? data.preview : null;
  function reset(next: typeof mode) {
    setMode(next); setConsent(false); setTitle(""); setNickname(""); setCode(""); setCheckedCode("");
  }
  return <div className="space-y-5">
    {data.rooms.length > 0 ? <ul className="divide-y divide-line rounded-md border border-line bg-panel">
      {data.rooms.map(room => <li key={room.id}>
        <button className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left" onClick={() => open(room.id)}>
          <LockKeyhole size={18} className="shrink-0 text-brass" />
          <span className="min-w-0 flex-1 font-medium">{room.title}
            <span className="block text-xs font-normal text-ink-dim">{room.owner ? "Моя комната" : "Участник"} · Участников {room.count} из 8</span>
          </span>
          <ChevronRight size={17} className="shrink-0 text-ink-dim" />
        </button>
      </li>)}
    </ul> : <div className="space-y-3">
      {features.game && <RoomScene />}
      <h2 className="pt-1 text-lg font-medium">Комната для своих</h2>
      <p className="text-sm leading-relaxed text-ink-dim">Пригласи до семи друзей. Поставьте общую цель, договоритесь о шагах и делитесь результатами.</p>
    </div>}
    {data.rooms.length >= 8 ? <p>Все восемь комнат заняты. Чтобы присоединиться к новой, выйди из одной.</p>
    : !mode ? <div className="grid gap-2">
      <PrimaryButton className="flex min-h-11 items-center justify-center gap-2" onClick={() => reset("create")}><Plus size={18} />Создать комнату</PrimaryButton>
      <GhostButton className="flex min-h-11 items-center justify-center gap-2" onClick={() => reset("join")}><KeyRound size={16} />Войти по коду</GhostButton>
    </div> : <Panel>
      <form className="space-y-4 text-sm" onSubmit={async e => {
        e.preventDefault();
        if (mode === "join" && !preview) {
          if (await run({ action: "preview", code })) setCheckedCode(code);
        } else if (consent) {
          await run(mode === "create" ? { action: "create", title, nickname, consent }
            : { action: "join", code, nickname, consent });
        }
      }}>
        {mode === "create" ? <label className="block">Название комнаты
          <input className={field} maxLength={48} value={title} required placeholder="Например, Книжный клуб"
            onChange={e => setTitle(e.target.value)} />
          <span className={quiet}>Название видно каждому, у кого есть действующий код.</span>
        </label> : preview ? <h2 className="text-lg">Войти в «{preview}»</h2> : <label className="block">Код приглашения
          <input autoComplete="off" autoCapitalize="none" spellCheck={false} className={field} value={code} maxLength={64}
            onChange={e => setCode(e.target.value.trim())} required placeholder="Вставь одноразовый код" />
          <span className={quiet}>Сначала проверим название комнаты. Вступление нужно будет подтвердить.</span>
        </label>}
        {(mode === "create" || preview) && <>
          <label className="block">Псевдоним только для этой комнаты
            <input autoComplete="off" className={field} value={nickname} maxLength={24} required placeholder="Например, Маяк"
              onChange={e => setNickname(e.target.value)} />
          </label>
          <label className="flex items-start gap-3 leading-relaxed">
            <input type="checkbox" className="mt-1 size-5 shrink-0 accent-brass" checked={consent} required onChange={e => setConsent(e.target.checked)} />
            Согласен показать участникам псевдоним, задания и шаги по дням{features.game && ", а также подарки"} в этой комнате.
          </label>
        </>}
        <div className="flex flex-wrap gap-2">
          <PrimaryButton disabled={mode === "join" && !preview ? !code : !consent || !nickname.trim() || mode === "create" && !title.trim()}>
            {mode === "create" ? "Создать" : preview ? "Вступить" : "Проверить код"}
          </PrimaryButton>
          <GhostButton type="button" onClick={() => reset(null)}>Отмена</GhostButton>
        </div>
      </form>
    </Panel>}
    <div className="flex items-start gap-3 border-t border-line pt-4">
      <LockKeyhole size={16} className="mt-0.5 shrink-0 text-brass" />
      <p className={quiet}>Личные цели, дневник и профиль Telegram остаются у тебя. Для публикации отчёта нужно отдельное согласие.</p>
    </div>
  </div>;
}
