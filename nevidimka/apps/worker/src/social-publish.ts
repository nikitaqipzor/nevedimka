import { setTimeout as delay } from "node:timers/promises";
import { instagramApiOrigin, type SocialDestination } from "@nevidimka/shared-types";

type Submission = { text: string; videoUrl?: string; image?: { url: string } | { bytes: Buffer } };
export type SocialTransport = { request: typeof fetch; wait: () => Promise<void> };

export class SocialPublishError extends Error {
  constructor(readonly outcome: "failed" | "uncertain", message: string) {
    super(message);
    this.name = "SocialPublishError";
  }
}

/** Sends one approved submission. The caller must persist its claim before calling. */
export async function publishSocial(
  destination: SocialDestination,
  submission: Submission,
  transport: SocialTransport = { request: fetch, wait: () => delay(5000) },
): Promise<string> {
  const { platform, token } = destination;
  const { text, videoUrl, image } = submission;
  const fail = (message: string) => new SocialPublishError("failed", message);
  const uncertain = () => new SocialPublishError("uncertain", `${platform} publication result requires verification`);
  if (!token.trim()) throw fail("Missing publication access token");
  if (platform === "instagram" && !videoUrl && !image) throw fail("Instagram requires media");
  if (platform === "x" && videoUrl) throw fail("X video uploads are not supported");
  if (!text.trim() && !videoUrl && !image) throw fail("Publication is empty");
  if (videoUrl && image) throw fail("Expected a single media attachment");
  if (image && (platform === "x" ? !("bytes" in image) : !("url" in image))) throw fail("Unsupported photo input for this platform");
  const imageUrl = image && "url" in image ? image.url : undefined;
  const mediaUrl = videoUrl ?? imageUrl;
  if (mediaUrl !== undefined) {
    const parsed = URL.canParse(mediaUrl) ? new URL(mediaUrl) : undefined;
    if (parsed?.protocol !== "https:" || parsed.username || parsed.password || parsed.hash) {
      throw fail("Expected an HTTPS media URL");
    }
  }

  async function request(url: string, body?: string | URLSearchParams, publishes = false): Promise<unknown> {
    try {
      const headers = new Headers({ Authorization: `Bearer ${token}` });
      if (typeof body === "string") headers.set("Content-Type", "application/json");
      const response = await transport.request(url, {
        headers, body, method: body === undefined ? "GET" : "POST",
        redirect: "error", signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        if (publishes && (response.status >= 500 || response.status === 408)) throw uncertain();
        throw fail(`${platform} rejected the request (HTTP ${response.status})`);
      }
      return await response.json();
    } catch (error) {
      if (error instanceof SocialPublishError) throw error;
      throw publishes ? uncertain() : fail(`${platform} preparation request failed`);
    }
  }

  function field(result: unknown, name: string): unknown {
    return result && typeof result === "object" ? Reflect.get(result, name) : undefined;
  }

  function readId(result: unknown, publishes: boolean): string {
    const id = field(result, "id");
    if (typeof id === "string" && id.trim()) return id;
    throw publishes ? uncertain() : fail(`${platform} did not return a container ID`);
  }

  if (platform === "x") {
    const body: { text?: string; media?: { media_ids: string[] } } = text.trim() ? { text } : {};
    if (image && "bytes" in image) {
      const { bytes } = image;
      if (bytes.length < 4 || bytes.length > 5_000_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
        throw fail("Expected a JPEG image of up to 5 MB");
      }
      const uploaded = await request("https://api.x.com/2/media/upload", JSON.stringify({
        media: bytes.toString("base64"), media_category: "tweet_image", media_type: "image/jpeg",
      }));
      body.media = { media_ids: [readId(field(uploaded, "data"), false)] };
    }
    const result = await request("https://api.x.com/2/tweets", JSON.stringify(body), true);
    return readId(field(result, "data"), true);
  }

  if (!/^\d+$/.test(destination.accountId)) throw fail("Invalid social account ID");
  if (platform === "instagram" && !/^v\d+\.\d+$/.test(destination.apiVersion)) {
    throw fail("Invalid Instagram API version");
  }

  const root = platform === "instagram"
    ? `${instagramApiOrigin(destination.loginMode)}/${destination.apiVersion}`
    : "https://graph.threads.com/v1.0";
  const resource = platform === "instagram" ? "media" : "threads";
  const form = new URLSearchParams();
  if (platform === "threads") form.set("media_type", imageUrl ? "IMAGE" : videoUrl ? "VIDEO" : "TEXT");
  if (platform === "instagram" && videoUrl) form.set("media_type", "REELS");
  if (text) form.set(platform === "instagram" ? "caption" : "text", text);
  if (videoUrl) form.set("video_url", videoUrl);
  if (imageUrl) form.set("image_url", imageUrl);
  const account = `${root}/${destination.accountId}`;
  const containerId = readId(await request(`${account}/${resource}`, form), false);

  if (videoUrl) {
    const statusField = platform === "instagram" ? "status_code" : "status";
    const statusUrl = `${root}/${encodeURIComponent(containerId)}?fields=${statusField}`;
    for (let attempt = 0; ; attempt++) {
      const status = field(await request(statusUrl), statusField);
      if (status === "FINISHED") break;
      if (status !== "IN_PROGRESS") throw fail(`${platform} video container did not finish processing`);
      if (attempt === 11) throw fail(`${platform} video processing timed out`);
      await transport.wait();
    }
  }

  const result = await request(`${account}/${resource}_publish`, new URLSearchParams({ creation_id: containerId }), true);
  return readId(result, true);
}
