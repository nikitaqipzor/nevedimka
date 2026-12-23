import type { ReelPlan, ReelVersion } from "@nevidimka/db";
import type { Take } from "@/lib/reelPlan";

export type Draft = Omit<ReelPlan, "labels" | "assets" | "voice" | "music"> & {
  takes: Take[];
  voice?: File;
  music?: File | "auto";
};
export type Version = Pick<ReelVersion, "id" | "revision" | "status">;
const known = new WeakMap<File, string>();
const path = "/api/studio/reel";
const headers = { "x-reel": "local" };

async function request(query: string, body?: FormData) {
  const resp = await fetch(path + query, { method: body ? "POST" : "GET", body, headers, cache: "no-store" });
  if (!resp.ok) {
    const problem = await resp.json().catch(() => ({}));
    throw Error(problem.message || "Версия недоступна");
  }
  return resp;
}
export async function latest(id = ""): Promise<ReelVersion | null> {
  return (await request(id ? "?id=" + id : "")).json();
}
export async function history(): Promise<Version[]> {
  return (await request("?part=history")).json();
}
export async function media(id: string, key = "output") {
  const blob = await (await request("?id=" + id + "&part=" + key)).blob();
  const file = new File([blob], key === "output" ? "life-reel.mp4" : "материал", { type: blob.type });
  if (key !== "output") known.set(file, key);
  return file;
}
export async function restore(row: ReelVersion): Promise<Draft> {
  const { labels, assets, voice, music, ...fields } = row.plan;
  const takes = await Promise.all(assets.map(async (k, i) => ({ file: await media(row.id, k), label: labels[i] })));
  return {
    ...fields,
    takes,
    voice: voice ? await media(row.id, voice) : undefined,
    music: music === "auto" ? "auto" : music ? await media(row.id, music) : undefined,
  };
}
export async function persist(draft: Draft, base: string, enqueue: boolean): Promise<ReelVersion> {
  const { takes, voice, music, ...fields } = draft;
  const form = new FormData();
  form.set("action", enqueue ? "render" : "save");
  form.set("base", base);
  form.set("plan", JSON.stringify({ ...fields, labels: takes.map((t) => t.label) }));
  function append(name: string, file: File) {
    const key = known.get(file);
    if (key) form.append(name, key);
    else form.append(name, file, name);
  }
  takes.forEach((t) => append("shot", t.file));
  if (voice) append("voice", voice);
  if (music === "auto") form.set("music", "auto");
  else if (music) append("music", music);
  const row: ReelVersion = await (await request("", form)).json();
  takes.forEach((t, i) => known.set(t.file, row.plan.assets[i]));
  if (voice && row.plan.voice) known.set(voice, row.plan.voice);
  if (music && music !== "auto" && row.plan.music) known.set(music, row.plan.music);
  return row;
}
export async function transcribe(id: string): Promise<{scenes: ReelPlan["scenes"]; repeats: boolean}> {
  const form = new FormData();
  form.set("action", "transcribe");
  form.set("base", id);
  return (await request("", form)).json();
}
export async function cancel(id: string) {
  const form = new FormData();
  form.set("action", "cancel");
  form.set("base", id);
  await request("", form);
}
export const phases: Record<string, string> = {
  draft: "Черновик сохранён",
  queued: "В очереди",
  speech: "Обработка речи",
  editing: "Монтаж",
  checking: "Проверка MP4",
  ready: "Готово",
  failed: "Ошибка монтажа",
  cancelled: "Отменено",
};
export function failure(reason: string | null) {
  const [key, n] = (reason || "").split(":");
  const errors: Record<string, string> = {
    "voice-mismatch": "Прочитай все фразы в том же порядке или исправь текст.",
    "no-speech": "Проверь громкость записи и текст.",
    "too-long": "Сократи озвучку до 89 секунд.",
    whisper: "Распознавание недоступно. Выбери синтез.",
    synth: "Синтез недоступен. Используй свой голос.",
    size: "Превышен лимит 20 МБ. Выбери 720p или сократи текст.",
    short: "Сцена " + n + " короче речи. Расширь интервал, добавь фото или замени клип.",
    media: "Проверь файл сцены " + (n || "") + " и его длительность.",
    disk: "Недостаточно места у воркера.",
    revoked: "Проверь доступ к записям.",
  };
  return errors[key] || "Не удалось проверить готовый MP4. Проверь файлы и повтори.";
}
