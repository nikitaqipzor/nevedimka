"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ContentDraft } from "@nevidimka/shared-types";
import { ApiError, apiFetch } from "@/lib/apiClient";
import { EmptyState, Eyebrow, GhostButton, Panel, PrimaryButton } from "@/components/ui";
import { MediaComposer } from "./MediaComposer";
import { takeStoryDraft, type StoryDraft } from "@/lib/storyToStudio";

interface ContentListResponse {
  aiConfigured: boolean;
  drafts: ContentDraft[];
  recentEvidences: { id: string; text: string }[];
}

const STATUS_LABEL: Record<ContentDraft["status"], string> = {
  draft: "черновик",
  editing: "редактируется",
  ready_for_review: "готово к выбору",
  confirmed: "подтверждено",
  publishing: "публикуется",
  published: "опубликовано",
  failed: "отменено / ошибка",
};

export default function StudioPage() {
  const router = useRouter();
  const [data, setData] = useState<ContentListResponse | null>(null);
  const [composing, setComposing] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState("");
  const [evidenceId, setEvidenceId] = useState<string>();
  const [story, setStory] = useState<StoryDraft>();
  const [localReels, setLocalReels] = useState(false);

  async function load() {
    setLoadError(false);
    try {
      setData(await apiFetch<ContentListResponse>("/api/content"));
    } catch {
      setLoadError(true);
    }
  }

  useEffect(() => {
    load();
    const draft = takeStoryDraft();
    setLocalReels(process.env.NODE_ENV === "development" && ["localhost", "127.0.0.1"].includes(location.hostname));
    if (draft?.file) {
      setStory(draft);
    } else if (draft) {
      setText(draft.caption);
      setComposing(true);
    }
  }, []);

  async function createFromText(sourceText: string, sourceEvidenceId?: string) {
    if (!sourceText.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await apiFetch<{ draft: ContentDraft }>("/api/content", {
        method: "POST",
        body: JSON.stringify({ sourceText, sourceEvidenceId }),
      });
      router.push(`/studio/${res.draft.id}`);
    } catch (err) {
      setError(err instanceof ApiError && [400, 429, 503].includes(err.status)
        ? err.message : "Не удалось получить ответ. Проверь историю перед повторной отправкой.");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-5 pt-6">
      <Eyebrow>Студия контента</Eyebrow>
      {localReels && !story && <Link href="/studio/reel" className="mt-4 flex items-center gap-3 rounded-md border border-line bg-panel p-3">
        <span className="h-16 w-10 rounded-sm bg-cover" style={{backgroundImage:"url(/reel-180.png)",backgroundSize:"400% 200%",backgroundPosition:"0 100%"}} />
        <span><span className="block font-medium text-brass">Создать Reels из моей жизни</span>
          <span className="text-xs text-ink-dim">Дневник, кадры и голос · на этом ПК</span></span>
      </Link>}
      {story && (
        <p role="status" className="mt-3 text-sm text-ink-dim">
          Черновик из истории. Проверь, какие личные детали видны в кадре и подписи.
        </p>
      )}
      <MediaComposer story={story} onClearStory={() => setStory(undefined)} />

      <div className="mt-6"><Eyebrow>Текстовый редактор</Eyebrow></div>
      {!composing ? (
        <PrimaryButton className="mt-4 w-full" onClick={() => setComposing(true)}>
          Новый пост
        </PrimaryButton>
      ) : (
        <Panel className="mt-4">
          {!!data?.recentEvidences.length && (
            <div className="mb-3 space-y-1.5">
              <div className="text-xs text-ink-faint">Из недавней записи:</div>
              {data.recentEvidences.map((e) => (
                <button
                  key={e.id}
                  disabled={busy}
                  onClick={() => { setText(e.text); setEvidenceId(e.id); setError(""); }}
                  className="block w-full rounded-sm border border-line bg-panel-raised px-3 py-2 text-left text-xs text-ink-dim"
                >
                  {e.text.length > 80 ? e.text.slice(0, 80) + "…" : e.text}
                </button>
              ))}
            </div>
          )}
          {data?.aiConfigured === false && <p className="mb-3 text-sm text-ink-dim">
            AI-редактор пока не подключён. Скачай текст перед выходом. Он не сохранится в истории и не будет опубликован.
          </p>}
          <label htmlFor="post-text" className="text-xs text-ink-faint">Текст для редактора</label>
          <textarea
            id="post-text"
            disabled={busy}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            placeholder="О чём пост…"
            className="mt-1.5 w-full rounded-sm border border-line bg-panel-raised p-2.5 text-sm text-ink placeholder:text-ink-faint"
          />
          {error && <p role="alert" className="text-sm text-warn">{error}</p>}
          <div className="mt-2 flex gap-2">
            {data?.aiConfigured === false ? (
              <PrimaryButton disabled={!text.trim()} onClick={() => {
                const link = document.createElement("a");
                link.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
                link.download = "nevidimka-post.txt";
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 1000);
              }}>Скачать текст</PrimaryButton>
            ) : <PrimaryButton disabled={!data || busy || !text.trim()} onClick={() => createFromText(text, evidenceId)}>
              {busy ? "Готовлю варианты…" : "Продолжить"}
            </PrimaryButton>}
            <GhostButton
              onClick={() => {
                setComposing(false);
                setText("");
                setEvidenceId(undefined);
                setError("");
              }}
            >
              Отмена
            </GhostButton>
          </div>
        </Panel>
      )}

      <Link href="/studio/video" className="mt-4 block rounded-sm border border-line px-4 py-2.5 text-sm text-ink">Видео и обложки</Link>
      <Link href="/studio/history" className="mt-2 block rounded-sm border border-line px-4 py-2.5 text-sm text-ink">История публикаций</Link>
      <p className="mt-4 text-xs text-ink-dim">X · публикация вручную</p>
      <Link href="/studio/x" className="mt-2 block rounded-sm border border-line px-4 py-2.5 text-sm text-ink">
        Фото и подпись для X
      </Link>

      <div className="mt-6 space-y-2">
        <Eyebrow>История</Eyebrow>
        {loadError && <GhostButton onClick={load}>Не удалось загрузить историю. Повторить</GhostButton>}
        {data === null && !loadError && <div className="mt-2 text-sm text-ink-faint">Загрузка…</div>}
        {data?.drafts.length === 0 && (
          <div className="mt-2">
            <EmptyState title="Постов пока нет" />
          </div>
        )}
        {data?.drafts.map((d) => (
          <button key={d.id} onClick={() => router.push(`/studio/${d.id}`)} className="block w-full">
            <Panel className="mt-2 text-left">
              <div className="line-clamp-2 text-sm text-ink">{d.sourceText}</div>
              <div className="mt-1.5 font-mono text-[11px] text-ink-faint">
                {STATUS_LABEL[d.status]}
              </div>
            </Panel>
          </button>
        ))}
      </div>
    </div>
  );
}
