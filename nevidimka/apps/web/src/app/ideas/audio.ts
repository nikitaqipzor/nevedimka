export const voiceLimit = 6 * 1024 * 1024;
export const secondsLimit = 90;

export const formats = new Map([
  ["audio/webm", "matroska"], ["audio/ogg", "ogg"], ["audio/mp4", "mov"],
  ["audio/x-m4a", "mov"], ["audio/mpeg", "mp3"], ["audio/wav", "wav"],
  ["audio/x-wav", "wav"], ["audio/aac", "aac"],
]);

export function audioMime(type: string) {
  return type.split(";")[0].trim().toLowerCase();
}

export async function requestTranscript(audio: Blob, signal: AbortSignal) {
  const res = await fetch("/api/ideas/incubator/dictation", {
    method: "POST", headers: { "Content-Type": audioMime(audio.type) }, body: audio, signal,
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || typeof result?.text !== "string" || !result.text.trim()) {
    throw new Error(result?.message || "Не удалось распознать запись. Попробуй ещё раз.");
  }
  return result.text.trim();
}
