"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Eyebrow, GhostButton, Panel, PrimaryButton } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/apiClient";

type Platform = "instagram" | "x" | "threads";
type Status = "queued" | "sending" | "published" | "failed" | "uncertain";

interface Option {
  platform: Platform;
  enabled: boolean;
  reason?: string;
  status?: Status | null;
}

interface PublishingDetails {
  options: Option[];
  preview: { revision: string; text: string; videoUrl?: string } | null;
}

const LABEL: Record<Platform, string> = {
  instagram: "Instagram Reels",
  x: "X (Twitter)",
  threads: "Threads",
};

const STATUS_LABEL: Record<Status, string> = {
  queued: "В очереди",
  sending: "Отправляется",
  published: "Опубликовано",
  failed: "Ошибка отправки",
  uncertain: "Проверьте публикацию на площадке",
};

function canSelect(option: Option) {
  return option.enabled && (!option.status || option.status === "failed");
}

export function SocialPublishing({ kind, id, sourceState }: {
  kind: "text" | "video";
  id: string;
  sourceState: string;
}) {
  const endpoint = `/api/social?${new URLSearchParams({ kind, id })}`;
  const [details, setDetails] = useState<PublishingDetails | null>(null);
  const [selection, setSelection] = useState<{ revision: string; platforms: Platform[] } | null>(null);
  const [readError, setReadError] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const submitting = useRef(false);
  const optionId = useId();

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    async function refresh() {
      try {
        const result = await apiFetch<PublishingDetails>(endpoint, { signal: controller.signal, cache: "no-store" });
        if (controller.signal.aborted) return;
        setDetails(result);
        setReadError(false);
        if (result.options.some(({ status }) => status === "queued" || status === "sending")) {
          timer = window.setTimeout(refresh, 5000);
        }
      } catch {
        if (!controller.signal.aborted) setReadError(true);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [endpoint, reload, sourceState]);

  const preview = details?.preview;
  const selected = preview && selection?.revision === preview.revision ? selection.platforms : [];
  const selectedPlatforms = details?.options.filter((option) => canSelect(option) && selected.includes(option.platform))
    .map(({ platform }) => platform) ?? [];

  function toggle(platform: Platform, checked: boolean) {
    if (!preview) return;
    setSelection({
      revision: preview.revision,
      platforms: checked ? [...selected, platform] : selected.filter((p) => p !== platform),
    });
  }

  async function publish() {
    if (!preview || !selectedPlatforms.length || submitting.current || readError) return;
    submitting.current = true;
    setBusy(true);
    setPublishError(null);
    try {
      await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify({ platforms: selectedPlatforms, revision: preview.revision }),
      });
    } catch (error) {
      setPublishError(error instanceof ApiError ? error.message : "Не удалось подтвердить отправку. Проверьте статусы площадок.");
    } finally {
      setSelection(null);
      setReload((value) => value + 1);
      setBusy(false);
      submitting.current = false;
    }
  }

  return (
    <Panel className="mt-4">
      <Eyebrow>Социальные сети</Eyebrow>
      {readError && (
        <div className="mt-3">
          <p role="alert" className="text-xs text-warn">Не удалось обновить статусы площадок.</p>
          <GhostButton className="mt-2" type="button" onClick={() => setReload((value) => value + 1)}>
            Обновить статусы
          </GhostButton>
        </div>
      )}
      {!details && !readError && <p role="status" className="mt-3 text-xs text-ink-dim">Проверяю доступность площадок…</p>}
      {!!details?.options.length && (
        <fieldset className="mt-3 space-y-2" disabled={busy || readError || !preview}>
          <legend className="text-xs text-ink-dim">Площадки для публикации</legend>
          {details.options.map((option) => (
            <label key={option.platform} className="flex min-h-11 items-start gap-2 rounded-sm border border-line px-3 py-2">
              <input
                className="mt-1 size-4 shrink-0 accent-brass"
                type="checkbox"
                disabled={!canSelect(option)}
                checked={selectedPlatforms.includes(option.platform)}
                aria-labelledby={`${optionId}-${option.platform}-name`}
                aria-describedby={`${optionId}-${option.platform}-status`}
                onChange={(event) => toggle(option.platform, event.target.checked)}
              />
              <span className="min-w-0 text-sm text-ink">
                <span id={`${optionId}-${option.platform}-name`}>{LABEL[option.platform]}</span>
                <span id={`${optionId}-${option.platform}-status`} aria-live="polite" className="block text-xs text-ink-dim">
                  {option.status && <span className="block">{STATUS_LABEL[option.status]}</span>}
                  {option.reason && <span className="block">{option.reason}</span>}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {preview && (
        <div className="mt-4 space-y-2">
          <Eyebrow>Предпросмотр публикации</Eyebrow>
          {preview.videoUrl && (
            <video src={preview.videoUrl} controls preload="none" className="max-h-96 w-full rounded-sm" />
          )}
          {preview.text && <p className="whitespace-pre-wrap break-words text-sm text-ink">{preview.text}</p>}
          <PrimaryButton type="button" disabled={busy || readError || !selectedPlatforms.length} onClick={publish}>
            {busy ? "Ставлю в очередь…" : "Подтвердить публикацию"}
          </PrimaryButton>
        </div>
      )}
      {publishError && <p role="alert" className="mt-3 text-xs text-warn">{publishError}</p>}
    </Panel>
  );
}
