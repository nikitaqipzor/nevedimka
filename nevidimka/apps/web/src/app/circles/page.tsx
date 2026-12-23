"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import type { CircleCommand, CircleReply } from "@nevidimka/db";
import { Eyebrow, GhostButton, LoadState } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/apiClient";
import { Activities } from "./Activities";
import { Lobby } from "./Lobby";
import { Access, People } from "./People";
import { RoomScene } from "./RoomScene";
import { features } from "@/lib/features";
import { Reports } from "./Reports";
import { link, quiet } from "./controls";

const tabs = ["Задания", "Отчёты", ...(features.game ? ["Друзья"] : []), "Доступ"];

export default function CirclesPage() {
  const [data, setData] = useState<CircleReply | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState(0);
  const pending = useRef(false);
  const sequence = useRef(0);
  const room = data?.room;
  const roomId = room?.id;
  const request = useCallback(async (id?: string, command?: CircleCommand, background = false) => {
    if (pending.current) return false;
    const generation = ++sequence.current;
    if (!background) {
      pending.current = true;
      setBusy(true);
      setError("");
    }
    try {
      const url = "/api/circles" + (id && !command ? "?roomId=" + encodeURIComponent(id) : "");
      const result = await apiFetch<CircleReply>(url, command
        ? { method: "POST", body: JSON.stringify(command), cache: "no-store" }
        : { cache: "no-store" });
      if (generation !== sequence.current) return false;
      setData(old => ({
        ...result,
        code: result.code ?? (result.room?.expiresAt && old?.room?.id === result.room.id
          && old.room.expiresAt === result.room.expiresAt ? old.code : undefined),
      }));
      if (!background && (!command || !("roomId" in command) || !result.room)) {
        setTab(0);
        if (command?.action !== "preview") window.scrollTo(0, 0);
      }
      return true;
    } catch (e) {
      if (generation !== sequence.current) return false;
      if (e instanceof ApiError && (e.status === 401 || e.status === 404 && (id || command && "roomId" in command))) {
        setData(null);
        setTab(0);
      }
      setError(e instanceof ApiError ? (e.status === 401 ? "Открой приложение заново." : e.message)
        : "Связь прервалась. Обнови данные перед повтором.");
      return false;
    } finally {
      if (!background) { pending.current = false; setBusy(false); }
    }
  }, []);

  useEffect(() => { void request(); }, [request]);
  useEffect(() => {
    if (!roomId) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void request(roomId, undefined, true);
    };
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [roomId, request]);

  if (!data) return <LoadState state={error ? "error" : "loading"} error={error} onRetry={() => request()} />;
  const run = (command: CircleCommand) => request(undefined, command);
  const me = room?.members.find(m => m.me);
  const props = room && me && { room, me, run };
  return <div className="space-y-4 px-5 pb-6 pt-4 [overflow-wrap:anywhere]" aria-busy={busy}>
    <div className="flex items-center justify-between">
      {room ? <button disabled={busy} onClick={() => request()} className={link}>
        <ArrowLeft size={16} />Все комнаты
      </button> : <Eyebrow>Вместе</Eyebrow>}
      <button className="flex size-11 items-center justify-center text-ink-dim" aria-label="Обновить"
        disabled={busy} onClick={() => request(roomId, undefined, !!roomId)}>
        <RefreshCw size={17} className={busy ? "motion-safe:animate-spin" : ""} />
      </button>
    </div>
    <div>
      <h1 className="text-xl font-medium">{room?.title ?? "Закрытые комнаты"}</h1>
      {room && <p className={quiet}>Участников {room.count} из 8 · {room.owner ? "Ты владелец" : "По приглашению"}</p>}
    </div>
    {error && <div role="alert" className="sticky top-2 z-10 rounded-md border border-warn bg-panel p-3 text-sm">
      {error}
      <GhostButton className="mt-2 block" disabled={busy} onClick={() => { setError(""); void request(roomId, undefined, true); }}>
        Обновить
      </GhostButton>
    </div>}
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      {props ? <>
        {features.game && tab !== 1 && <RoomScene members={props.room.members} />}
        <div className={`grid border-b border-line ${features.game ? "grid-cols-4" : "grid-cols-3"}`}>
          {tabs.map((label,i) => <button key={label} aria-pressed={i === tab}
            className="min-h-11 border-b-2 border-transparent text-sm text-ink-dim aria-pressed:border-brass aria-pressed:text-brass"
            onClick={() => setTab(i)}>{label}</button>)}
        </div>
        {tab === 0 && <Activities {...props} />}
        {tab === 1 && <Reports key={props.me.id} room={props.room} me={props.me}
          reload={() => request(props.room.id,undefined,true)} />}
        {features.game && tab === 2 && <People {...props} />}
        {tab === tabs.length - 1 && <Access {...props} key={data.code ?? "no-code"} code={data.code} />}
      </> : <Lobby data={data} open={id => request(id)} run={run} />}
    </fieldset>
  </div>;
}
