"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Film, Image as Photo, Mic, Type } from "lucide-react";
import type { StoryCut, StoryEdit, StoryScene } from "@nevidimka/db";
import { GhostButton } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/apiClient";
import { DiaryMedia } from "./EntryForm";

export function Director({ cut, setCut, scenes, request, disabled }: {
  cut: StoryCut; setCut: (cut: StoryCut) => void; scenes: StoryScene[];
  request: { date: string; fingerprint: string; kind: string }; disabled: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [proposal, setProposal] = useState<StoryEdit[]>();
  const [backup, setBackup] = useState<StoryEdit[]>();
  const [consent, setConsent] = useState(false);
  useEffect(() => { setProposal(undefined); setConsent(false); }, [cut.edits]);

  const update = (index: number, data: Partial<StoryEdit>) =>
    setCut({ ...cut, edits: cut.edits.map(e => e.index === index ? { ...e, ...data } : e) });

  async function direct() {
    setPending(true);
    setMessage("");
    try {
      const result = await apiFetch<{ edits: StoryEdit[] }>("/api/story/exports", {
        method: "POST", body: JSON.stringify({ ...request, cut, action: "direct", consent }),
      });
      setProposal(result.edits);
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Не удалось получить сценарий. Проверьте подключение.");
    } finally { setPending(false); }
  }

  const order = cut.edits.map(e => e.index);
  const excluded = scenes.map((_, i) => i).filter(i => !order.includes(i));
  function move(pos: number, step: number) {
    const edits = [...cut.edits];
    [edits[pos], edits[pos + step]] = [edits[pos + step], edits[pos]];
    setCut({ ...cut, edits });
  }

  return <fieldset disabled={disabled || pending} className="min-w-0 space-y-3">
    <label className="block text-sm">Закадровый голос
      <select value={cut.voice} className="mt-1 w-full rounded-sm border border-line bg-base p-2.5"
        onChange={e => setCut({ ...cut, voice: e.target.value as StoryCut["voice"] })}>
        <option value="Irina">Ирина · синтез речи</option>
        <option value="Pavel">Павел · синтез речи</option>
        <option value="none">Без диктора</option>
      </select>
    </label>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="h-4 w-4 accent-brass" checked={cut.music}
        onChange={e => setCut({ ...cut, music: e.target.checked })} />Авторская музыка
    </label>
    <p className="text-xs leading-relaxed text-ink-dim">Диктор читает текст поверх фотографий и немых кадров. Там, где есть звук видео или голосовая запись, останется оригинал.</p>

    <details className="rounded-sm border border-line bg-base/50 p-3">
      <summary className="cursor-pointer text-sm text-brass">Предложить сценарий с AI</summary>
      <div className="mt-3 space-y-3">
        <label className="flex items-start gap-2 text-xs leading-relaxed text-ink-dim">
          <input type="checkbox" checked={consent} className="mt-1 accent-brass" onChange={e => setConsent(e.target.checked)} />
          Разрешаю передать AI текст, даты и типы материалов выбранных сцен. Исключённые сцены и сами файлы останутся в приложении.
        </label>
        <GhostButton className="w-full" disabled={pending || !consent} onClick={direct}>
          {pending ? "Собираю сюжет…" : "Получить предложение"}
        </GhostButton>
        {message && <p role="alert" className="text-sm text-brass">{message}</p>}
        {proposal && <>
          <p className="text-xs leading-relaxed text-ink-dim">Сверьте факты. Применение заменит фразы и состав сцен. Смещения клипов сохранятся.</p>
          {proposal.map(row => <div key={row.index}>
            <p className="text-xs text-ink-dim">{scenes[row.index].label}</p>
            <p className="mt-1 text-sm">{row.text}</p>
          </div>)}
          <GhostButton className="w-full" onClick={() => {
            setBackup(cut.edits);
            setCut({ ...cut, edits: proposal.map(row => ({ ...row, start: cut.edits.find(e => e.index === row.index)?.start ?? 0 })) });
            setProposal(undefined);
            setMessage("Сценарий применён. Проверьте реплики перед монтажом.");
          }}>Применить сценарий</GhostButton>
        </>}
        {backup && <button className="text-sm text-brass" onClick={() => {
          setCut({ ...cut, edits: backup }); setBackup(undefined); setMessage("");
        }}>Вернуть мои реплики</button>}
      </div>
    </details>
    <details>
      <summary className="cursor-pointer py-1 text-sm text-ink">Сценарий и кадры · {cut.edits.length} из {scenes.length}</summary>
      <p className="mt-2 text-xs text-ink-dim">Нажмите на сцену, чтобы изменить текст, порядок или начало записи. Правки сохранятся при монтаже.</p>
      <ol className="mt-2 divide-y divide-line">
        {order.map((index, pos) => {
          const scene = scenes[index];
          const edit = cut.edits[pos];
          const type = scene.media?.mime.split("/")[0];
          const Icon = type === "audio" ? Mic : type === "image" ? Photo : type === "video" ? Film : Type;
          return <li key={index} className="py-3">
            <details>
              <summary className="cursor-pointer list-none">
                <span className="flex items-center gap-2 font-mono text-xs text-brass">
                  <Icon size={16} />{pos + 1} · {scene.label}<ChevronDown className="ml-auto shrink-0" size={16} />
                </span>
                <span className="mt-2 block text-sm leading-relaxed">{edit.text || "Добавьте текст"}</span>
              </summary>
              <div className="mt-3 space-y-2">
                {scene.media?.source === "entry" && <DiaryMedia mime={scene.media.mime}
                  url={"/api/story/media/" + scene.media.id + "?source=entry"} />}
                <textarea value={edit.text} maxLength={120} rows={3} aria-label={"Текст сцены " + (pos + 1)}
                  className="w-full rounded-sm border border-line bg-base p-2 text-base"
                  onChange={e => update(index, { text: e.target.value })} />
                {(type === "audio" || type === "video") && <label className="flex items-center justify-between gap-2 text-sm">
                  Начать с секунды
                  <input type="number" className="w-24 rounded-sm border border-line bg-base p-2"
                    min={0} max={3600} step={1} value={edit.start}
                    onChange={e => update(index, { start: Number(e.target.value) })} />
                </label>}
                <div className="flex flex-wrap gap-2">
                  <GhostButton aria-label="Поднять сцену" disabled={pos === 0} onClick={() => move(pos, -1)}><ChevronUp size={16} /></GhostButton>
                  <GhostButton aria-label="Опустить сцену" disabled={pos === order.length - 1} onClick={() => move(pos, 1)}><ChevronDown size={16} /></GhostButton>
                  <GhostButton disabled={order.length < 2} onClick={() =>
                    setCut({ ...cut, edits: cut.edits.filter(e => e.index !== index) })}>Исключить</GhostButton>
                </div>
              </div>
            </details>
          </li>;
        })}
      </ol>
      {excluded.map(index => <button key={index} className="block py-2 text-left text-xs text-brass"
        onClick={() => setCut({ ...cut, edits: [...cut.edits, { index, text: scenes[index].text, start: 0 }] })}>
        + Вернуть · {scenes[index].label}
      </button>)}
    </details>
  </fieldset>;
}
