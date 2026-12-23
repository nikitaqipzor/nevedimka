export interface TelegramClientOptions {
  botToken: string;
  /** Override for tests — defaults to the real Telegram Bot API. */
  apiBaseUrl?: string;
}

export class TelegramApiError extends Error {
  constructor(
    public method: string,
    message: string,
    public errorCode?: number
  ) {
    super(`Telegram API ${method} failed: ${message}`);
    this.name = "TelegramApiError";
  }
}

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Builds a Telegram Bot API request URL. Shared by callTelegramApi (JSON
 * requests) and sendChannelVideo (multipart, which must bypass
 * callTelegramApi) so this base-URL/token/method logic exists in exactly
 * one place — a past "lost line" bug in this exact logic once broke every
 * Telegram API call, caught only by real HTTP testing.
 */
function buildTelegramUrl(botToken: string, method: string, apiBaseUrl?: string): string {
  const base = apiBaseUrl?.trim() || process.env.TELEGRAM_API_BASE_URL?.trim() || "https://api.telegram.org";
  return `${base.replace(/\/+$/, "")}/bot${botToken}/${method}`;
}

async function callTelegramApi<T>(
  opts: TelegramClientOptions,
  method: string,
  params: Record<string, unknown>
): Promise<T> {
  const url = buildTelegramUrl(opts.botToken, method, opts.apiBaseUrl);

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const data = (await res.json()) as TelegramApiResponse<T>;

  if (data.ok === false) {
    throw new TelegramApiError(method, data.description ?? "unknown error", data.error_code);
  }
  if (data.ok !== true || data.result === undefined) {
    throw new Error(`Telegram API ${method} returned an invalid response`);
  }
  return data.result;
}

/** Escapes the subset of characters that break Telegram's HTML parse_mode. */
export function escapeTelegramHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Assembles the final channel post: a day-marker header (matching the
 * bot's existing "День N из M" voice) plus the confirmed body text, HTML-
 * escaped. This is PROJECT_SPEC.md's "Агент упаковки публикации" role,
 * implemented as plain formatting rather than an LLM call — assembling a
 * fixed structural header from numbers that are already computed
 * elsewhere doesn't need judgment, per section 10's "numbers are computed
 * by code" principle. If Release 4 adds video metadata to the packed post,
 * this may need to become a real AI call — revisit then, not before.
 */
export function formatChannelPost(params: {
  dayNumber: number;
  programLength: number;
  text: string;
}): string {
  const header = `<b>День ${params.dayNumber} из ${params.programLength}</b>`;
  const body = escapeTelegramHtml(params.text);
  return `${header}\n\n${body}`;
}

export interface TelegramSendResult {
  messageId: number;
}

/**
 * Sends a message to any chat_id — a channel, a group, or a user's private
 * chat (e.g. progress notifications from apps/worker back to the person
 * who uploaded a video). Telegram's sendMessage endpoint doesn't
 * distinguish between these; only the chat_id differs.
 */
export async function getMe(opts: TelegramClientOptions): Promise<{ id: number; username?: string }> {
  return callTelegramApi(opts, "getMe", {});
}

export async function sendChannelMessage(
  opts: TelegramClientOptions,
  channelId: string,
  html: string
): Promise<TelegramSendResult> {
  const result = await callTelegramApi<{ message_id: number }>(opts, "sendMessage", {
    chat_id: channelId,
    text: html,
    parse_mode: "HTML",
  });
  if (!Number.isInteger(result?.message_id) || result.message_id < 1) {
    throw new Error("Telegram API sendMessage did not confirm a message ID");
  }
  return { messageId: result.message_id };
}

export async function editChannelMessage(
  opts: TelegramClientOptions,
  channelId: string,
  messageId: number,
  html: string
): Promise<void> {
  await callTelegramApi(opts, "editMessageText", {
    chat_id: channelId,
    message_id: messageId,
    text: html,
    parse_mode: "HTML",
  });
}

export async function deleteChannelMessage(
  opts: TelegramClientOptions,
  channelId: string,
  messageId: number
): Promise<void> {
  await callTelegramApi(opts, "deleteMessage", {
    chat_id: channelId,
    message_id: messageId,
  });
}

/**
 * Verifies the bot can actually post in the configured channel, without
 * sending a visible message — used by the settings/onboarding step for
 * connecting a channel (PROJECT_SPEC.md section 7: "проверка прав бота").
 */
export async function getBotChatMember(
  opts: TelegramClientOptions,
  channelId: string,
  botUserId: number
): Promise<{ status: string; can_post_messages?: boolean }> {
  return callTelegramApi(opts, "getChatMember", {
    chat_id: channelId,
    user_id: botUserId,
  });
}

/** Both principals must be entitled to post in the selected channel. */
export async function verifyChannelAccess(
  channelId: string, telegramId: string, env: Record<string, string | undefined>,
): Promise<boolean> {
  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  const userId = Number(telegramId);
  if (!channelId.trim() || !botToken || !Number.isSafeInteger(userId) || userId <= 0 || String(userId) !== telegramId) return false;
  const opts = { botToken, apiBaseUrl: env.TELEGRAM_API_BASE_URL };
  const me = await getMe(opts);
  if (!Number.isSafeInteger(me.id) || me.id <= 0 || me.id === userId) return false;
  for (const id of [me.id, userId]) {
    const member = await getBotChatMember(opts, channelId, id);
    if (member.status !== "creator" && !(member.status === "administrator" && member.can_post_messages === true)) return false;
  }
  return true;
}

export async function sendStudioMedia(
  opts: TelegramClientOptions, channelId: string, bytes: Buffer, mime: string, caption: string,
): Promise<TelegramSendResult> {
  const video = mime === "video/mp4";
  if (!video && mime !== "image/jpeg" && mime !== "image/png") throw new Error("Unsupported media");
  const form = new FormData();
  form.append("chat_id", channelId);
  if (caption) form.append("caption", caption);
  const filename = video ? "upload.mp4" : mime === "image/png" ? "upload.png" : "upload.jpg";
  form.append(video ? "video" : "photo", new Blob([new Uint8Array(bytes)], { type: mime }), filename);
  return uploadMedia(opts, video ? "sendVideo" : "sendPhoto", form);
}

/**
 * Publishes a rendered video to the channel. Unlike the text methods above,
 * Telegram requires an actual file upload for this (multipart/form-data),
 * not a JSON body, so this bypasses callTelegramApi and builds the request
 * directly. Reads the file into memory — fine for Release 4's MVP duration
 * cap (see packages/video's VIDEO_LIMITS), but would need streaming for
 * much longer videos.
 */
export async function sendChannelVideo(
  opts: TelegramClientOptions,
  channelId: string,
  videoPath: string,
  params: { captionHtml?: string; coverPath?: string } = {}
): Promise<TelegramSendResult> {
  const { readFile } = await import("node:fs/promises");

  const form = new FormData();
  form.append("chat_id", channelId);
  if (params.captionHtml) {
    form.append("caption", params.captionHtml);
    form.append("parse_mode", "HTML");
  }
  form.append("video", new Blob([await readFile(videoPath)]), "video.mp4");
  if (params.coverPath) {
    form.append("thumbnail", new Blob([await readFile(params.coverPath)]), "cover.jpg");
  }
  form.append("supports_streaming", "true");

  return uploadMedia(opts, "sendVideo", form);
}

async function uploadMedia(opts: TelegramClientOptions, method: "sendPhoto" | "sendVideo", form: FormData): Promise<TelegramSendResult> {
  const url = buildTelegramUrl(opts.botToken, method, opts.apiBaseUrl);

  // Deliberately no Content-Type header here: fetch sets the correct
  // multipart boundary itself when the body is a FormData instance.
  const res = await fetch(url, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(3 * 60_000), // video uploads take longer than a JSON call
  });
  const data = (await res.json()) as TelegramApiResponse<{ message_id: number }>;

  if (data.ok === false) {
    throw new TelegramApiError(method, data.description ?? "unknown error", data.error_code);
  }
  if (!res.ok || data.ok !== true || !data.result || !Number.isSafeInteger(data.result.message_id) || data.result.message_id <= 0) {
    throw new Error(`Telegram API ${method} did not confirm a message ID`);
  }
  return { messageId: data.result.message_id };
}
