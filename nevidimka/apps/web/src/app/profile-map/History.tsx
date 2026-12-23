import { useState } from "react";
import { EmptyState, GhostButton, LoadState } from "@/components/ui";
import { apiFetch } from "@/lib/apiClient";
import { useLoad } from "@/lib/useLoad";
import { displayDate, endpoint, message, topics, type Change } from "./model";

type Page = { changes: Change[]; next: string | null };
const historyPath = endpoint + "/history";

export function History() {
  const { data, state, error, reload } = useLoad(() => apiFetch<Page>(historyPath));
  const [more, setMore] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const page = more ?? data;
  if (!page) return <LoadState state={state} error={error} onRetry={reload} />;
  if (!page.changes.length) return <EmptyState title="Изменений пока нет" hint="Здесь появятся записи и их предыдущие версии." />;

  async function loadMore(current: Page) {
    setBusy(true);
    setProblem("");
    try {
      const result = await apiFetch<Page>(historyPath + "?before=" + current.next);
      setMore({ changes: current.changes.concat(result.changes), next: result.next });
    } catch (err) {
      setProblem(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2 className="text-lg font-medium">Как менялась карта</h2>
      <ol className="ml-1.5 mt-4 border-l border-line pl-5">
        {page.changes.map(({ eventId, recordedAt, previous, category, text, origin }) => (
          <li key={eventId} className="relative pb-6 text-sm">
            <span aria-hidden className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-brass" />
            <time className="text-xs text-ink-dim" dateTime={recordedAt}>{displayDate(recordedAt)}</time>
            <div className="my-1 text-brass">
              {topics[category][0]} · {previous ? "правка" : origin === "reviewed" ? "вывод принят" : "добавлено"}
            </div>
            {previous && <p className="mb-2 whitespace-pre-wrap border-l border-line pl-2 text-ink-dim [overflow-wrap:anywhere]">
              Было{previous.category !== category && " (" + topics[previous.category][0] + ")"} — {previous.text}
            </p>}
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{previous ? "Стало — " : ""}{text}</p>
          </li>
        ))}
      </ol>
      {problem && <p className="mb-2 text-sm" role="alert">{problem}</p>}
      {page.next && <GhostButton disabled={busy} onClick={() => loadMore(page)}>
        {busy ? "Загрузка…" : "Раньше"}
      </GhostButton>}
    </>
  );
}
