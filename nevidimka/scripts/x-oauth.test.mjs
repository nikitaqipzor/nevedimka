import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { createXOAuth, startXCallback, requestXTokens } from "./x-oauth.mjs";

test("X authorization uses explicit scopes, state and S256 PKCE", () => {
  const { url, state, verifier } = createXOAuth("client-test");
  const parsed = new URL(url);
  assert.equal(parsed.origin, "https://x.com");
  assert.equal(parsed.searchParams.get("response_type"), "code");
  assert.equal(parsed.searchParams.get("redirect_uri"), "http://127.0.0.1:4391/callback");
  assert.equal(parsed.searchParams.get("state"), state);
  assert.equal(parsed.searchParams.get("code_challenge_method"), "S256");
  assert.equal(parsed.searchParams.get("code_challenge"), createHash("sha256").update(verifier).digest("base64url"));
  assert.equal(parsed.searchParams.get("scope"), "tweet.read tweet.write users.read offline.access media.write");
});

test("the loopback callback rejects wrong state and resolves a valid code only once", async () => {
  const session = await startXCallback("expected", 0);
  try {
    assert.equal((await fetch(`${session.redirectUri}?state=wrong&code=invalid`)).status, 400);
    assert.equal((await fetch(`${session.redirectUri}?state=expected&code=approved`)).status, 200);
    assert.equal(await session.code, "approved");
  } finally {
    session.close();
  }
});

test("X token exchange verifies required publish permissions and hides provider errors", async () => {
  const result = await requestXTokens("client-test", { grant_type: "authorization_code", code: "approved" }, async (url, init) => {
    assert.equal(url, "https://api.x.com/2/oauth2/token");
    assert.equal(init.body.get("client_id"), "client-test");
    return Response.json({ token_type: "bearer", access_token: "access", refresh_token: "refresh", scope: "users.read tweet.read tweet.write offline.access media.write" });
  });
  assert.equal(result.access_token, "access");
  await assert.rejects(requestXTokens("client-test", {}, async () => Response.json({ message: "private" }, { status: 401 })), { message: "X token endpoint returned HTTP 401" });
  await assert.rejects(requestXTokens("client-test", {}, async () => Response.json({ access_token: "access", scope: "users.read" })), /required scopes/);
});
