import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, rename, writeFile, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const host = "127.0.0.1";
const port = 4391;
const callbackPath = "/callback";
const scopes = ["tweet.read", "tweet.write", "users.read", "offline.access", "media.write"];

export function createXOAuth(clientId) {
  const redirectUri = `http://${host}:${port}${callbackPath}`;
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(32).toString("base64url");
  const url = new URL("https://x.com/i/oauth2/authorize");
  url.search = new URLSearchParams({
    response_type: "code", client_id: clientId, redirect_uri: redirectUri,
    scope: scopes.join(" "), state, code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  return { url: url.href, state, verifier, redirectUri };
}

export async function startXCallback(state, listenPort = port) {
  let receive;
  let fail;
  let used = false;
  let origin;
  const code = new Promise((resolve, reject) => { receive = resolve; fail = reject; });
  const settings = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  const respond = (response, status, message) => response.writeHead(status, { ...settings, "Content-Type": "text/plain; charset=utf-8" }).end(message);
  const server = createServer((request, response) => {
    if (request.method !== "GET" || request.headers.host !== new URL(origin).host || !request.url?.startsWith("/")) {
      return respond(response, 404, "Not found");
    }
    const current = new URL(request.url, origin);
    if (current.origin !== origin || current.pathname !== callbackPath) return respond(response, 404, "Not found");
    if (used) return respond(response, 409, "Authorization received. You can close this tab.");
    const values = current.searchParams.getAll("state");
    const supplied = Buffer.from(values[0] ?? "");
    const expected = Buffer.from(state);
    if (values.length !== 1 || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return respond(response, 400, "Invalid authorization state");
    }
    if (current.searchParams.has("error")) {
      used = true;
      respond(response, 400, "X authorization declined.");
      fail(new Error("X authorization declined"));
      return;
    }
    const codes = current.searchParams.getAll("code");
    if (codes.length !== 1 || !codes[0] || codes[0].length > 2048) return respond(response, 400, "Missing authorization code");
    used = true;
    respond(response, 200, "Authorization received. You can close this tab.");
    receive(codes[0]);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(listenPort, host, () => {
      origin = `http://${host}:${server.address().port}`;
      resolve();
    });
  });
  const timeout = setTimeout(() => fail(new Error("X authorization expired")), 15 * 60_000);
  return { code, redirectUri: `${origin}${callbackPath}`, close: () => {
    clearTimeout(timeout);
    server.close();
  } };
}

export async function requestXTokens(clientId, params, request = fetch) {
  const response = await request("https://api.x.com/2/oauth2/token", {
    method: "POST", body: new URLSearchParams({ ...params, client_id: clientId }),
    redirect: "error", signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`X token endpoint returned HTTP ${response.status}`);
  const tokens = await response.json();
  if (!scopes.every((scope) => typeof tokens.scope === "string" && tokens.scope.split(/\s+/).includes(scope))) {
    throw new Error("X did not grant the required scopes");
  }
  if (tokens.token_type?.toLowerCase() !== "bearer" || !tokens.access_token || !tokens.refresh_token) {
    throw new Error("X did not return both expected tokens");
  }
  return tokens;
}

async function saveTokens(file, clientId, tokens) {
  const values = { X_OAUTH_CLIENT_ID: clientId, X_USER_ACCESS_TOKEN: tokens.access_token, X_REFRESH_TOKEN: tokens.refresh_token };
  if (Object.values(values).some((value) => typeof value !== "string" || !/^[a-zA-Z0-9._~-]+$/.test(value))) {
    throw new Error("Unexpected X credential format");
  }
  const temporary = `${file}.${randomBytes(8).toString("hex")}.tmp`;
  await writeFile(temporary, Object.entries(values).map(([key, value]) => `${key}=${value}\n`).join(""), { flag: "wx", mode: 0o600 });
  try {
    await rename(temporary, file);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

async function main() {
  const file = fileURLToPath(new URL("../.env.x.local", import.meta.url));
  const existing = dotenv.parse(await readFile(file).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return "";
  }));
  const arg = process.argv[2];
  const clientId = arg === "--refresh" ? existing.X_OAUTH_CLIENT_ID : arg;
  if (!clientId || !/^[a-zA-Z0-9_-]+$/.test(clientId)) throw new Error("Usage: npm run social:x:authorize -- <X OAuth 2.0 Client ID> or --refresh");
  if (arg === "--refresh") {
    if (!existing.X_REFRESH_TOKEN) throw new Error("X authorization must be completed first");
    const tokens = await requestXTokens(clientId, { grant_type: "refresh_token", refresh_token: existing.X_REFRESH_TOKEN });
    await saveTokens(file, clientId, tokens);
  } else {
    const auth = createXOAuth(clientId);
    const callback = await startXCallback(auth.state);
    try {
      console.log(auth.url);
      const code = await callback.code;
      const tokens = await requestXTokens(clientId, {
        grant_type: "authorization_code", code, redirect_uri: auth.redirectUri, code_verifier: auth.verifier,
      });
      await saveTokens(file, clientId, tokens);
    } finally {
      callback.close();
    }
  }
  console.log("X tokens saved in .env.x.local");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    const message = /^(Usage:|X |Unexpected )/.test(error.message) ? error.message : "Could not complete X authorization";
    console.error(message);
    process.exitCode = 1;
  });
}
