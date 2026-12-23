// A one-time, same-tab handoff during client-side navigation. No journal text
// or personal media goes into the URL, Web Storage, or a publication queue.
export type StoryDraft = { file: File | null; caption: string; reel?: {id:string;revision:number} };

let pending: StoryDraft | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;

function clearDraft() {
  pending = undefined;
  clearTimeout(expiry);
  window.removeEventListener("pagehide", clearDraft);
}

export async function stageStoryForStudio(file: File | null, caption: string, reel?: StoryDraft['reel']): Promise<void> {
  clearDraft();
  if (!file && !caption.trim()) throw new Error("Добавь текст для публикации.");
  if (file && (!file.size || file.size > 20 * 1024 * 1024 ||
    !["video/mp4", "image/jpeg", "image/png"].includes(file.type))) {
    throw new Error("Студия принимает JPEG, PNG и MP4 размером до 20 МБ.");
  }
  pending = { file, caption, ...(reel ? {reel} : {}) };
  expiry = setTimeout(clearDraft, 60_000);
  window.addEventListener("pagehide", clearDraft, { once: true });
}

export function takeStoryDraft(): StoryDraft | undefined {
  const draft = pending;
  clearDraft();
  return draft;
}
