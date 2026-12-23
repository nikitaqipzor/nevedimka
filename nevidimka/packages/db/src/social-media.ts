import { createHmac, timingSafeEqual } from "node:crypto";

const ttlSeconds = 30 * 60;
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const nowSeconds = () => Math.floor(Date.now() / 1000);

type MediaSettings = { origin: string; secret: string };

export function readSocialMediaSettings(env: Record<string, string | undefined>): MediaSettings | null {
  const origin = env.SOCIAL_MEDIA_ORIGIN?.trim();
  const secret = env.SOCIAL_MEDIA_SIGNING_SECRET?.trim();
  if (!origin || !secret || Buffer.byteLength(secret) < 32 || !URL.canParse(origin)) return null;
  const url = new URL(origin);
  if (url.protocol !== "https:" || ![url.origin, `${url.origin}/`].includes(origin)) return null;
  return { origin: url.origin, secret };
}

function signature(secret: string, deliveryId: string, payload: string): Buffer {
  return createHmac("sha256", secret).update(`social-media:v1:${deliveryId}:${payload}`).digest();
}

export function signSocialMediaUrl(
  settings: MediaSettings,
  delivery: { userId: string; deliveryId: string },
  now = nowSeconds(),
): string {
  const { deliveryId, userId } = delivery;
  if (!uuid.test(deliveryId) || !uuid.test(userId)) throw new Error("Invalid social delivery identity");
  const payload = `${userId}.${now + ttlSeconds}`;
  const grant = `${payload}.${signature(settings.secret, deliveryId, payload).toString("base64url")}`;
  const url = new URL(`/api/social/media/${deliveryId}`, settings.origin);
  url.searchParams.set("grant", grant);
  return url.href;
}

export function verifySocialMediaGrant(secret: string, deliveryId: string, grant: string | null, now = nowSeconds()): string | null {
  if (!uuid.test(deliveryId) || !grant || grant.length > 128) return null;
  const [userId, expires, mac, extra] = grant.split(".");
  if (!userId || !expires || !mac || extra !== undefined || !uuid.test(userId) || !/^\d{1,12}$/.test(expires) || !/^[\w-]{43}$/.test(mac)) return null;
  const ttl = Number(expires) - now;
  if (ttl <= 0 || ttl > ttlSeconds) return null;
  const supplied = Buffer.from(mac, "base64url");
  const expected = signature(secret, deliveryId, `${userId}.${expires}`);
  return timingSafeEqual(supplied, expected) ? userId : null;
}
