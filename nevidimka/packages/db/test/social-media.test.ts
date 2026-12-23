import assert from "node:assert/strict";
import { test } from "node:test";
import { readSocialMediaSettings, signSocialMediaUrl, verifySocialMediaGrant } from "../src/social-media.js";

const userId = "00000000-0000-0000-0000-000000000001";
const deliveryId = "00000000-0000-0000-0000-000000000002";
const secret = "test-secret-with-at-least-thirty-two-characters";
const settings = { origin: "https://media.example", secret };
const now = 1_800_000_000;

test("only explicit HTTPS origins and strong signing secrets are accepted", () => {
  assert.deepEqual(readSocialMediaSettings({ SOCIAL_MEDIA_ORIGIN: "https://media.example/", SOCIAL_MEDIA_SIGNING_SECRET: secret }), settings);
  for (const origin of ["http://media.example", "https://media.example/dir", "https://me@media.example", "https://media.example/?q=1"]) {
    assert.equal(readSocialMediaSettings({ SOCIAL_MEDIA_ORIGIN: origin, SOCIAL_MEDIA_SIGNING_SECRET: secret }), null);
  }
  assert.equal(readSocialMediaSettings({ SOCIAL_MEDIA_ORIGIN: settings.origin, SOCIAL_MEDIA_SIGNING_SECRET: "short" }), null);
});

test("media grants are bound to a single delivery and expire in 30 minutes", () => {
  const url = new URL(signSocialMediaUrl(settings, { userId, deliveryId }, now));
  assert.equal(url.origin, settings.origin);
  assert.equal(url.pathname, `/api/social/media/${deliveryId}`);
  const grant = url.searchParams.get("grant")!;
  assert.equal(verifySocialMediaGrant(secret, deliveryId, grant, now + 1799), userId);
  assert.equal(verifySocialMediaGrant(secret, deliveryId, grant, now + 1800), null);
  assert.equal(verifySocialMediaGrant(secret, userId, grant, now), null);
  assert.equal(verifySocialMediaGrant(secret, deliveryId, `1${grant}`, now), null);
  assert.equal(verifySocialMediaGrant(`${secret}different`, deliveryId, grant, now), null);
  assert.equal(verifySocialMediaGrant(secret, deliveryId, null, now), null);
});
