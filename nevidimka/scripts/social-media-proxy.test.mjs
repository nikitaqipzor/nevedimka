import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

test("media proxy preserves size for HEAD and streams exact byte ranges", { timeout: 10000 }, async t => {
  const upstream = createServer((req, res) => {
    const partial = req.headers.range === "bytes=1-2";
    res.writeHead(partial ? 206 : 200, {
      "x-media-length": partial ? "2" : "4",
      ...(partial ? { "content-range": "bytes 1-2/4" } : {}),
    });
    res.end(partial ? "bc" : "abcd");
  });
  upstream.listen(0, "127.0.0.1");
  t.after(() => upstream.close());
  await once(upstream, "listening");
  const proxy = spawn(process.execPath, [fileURLToPath(new URL("./social-media-proxy.mjs", import.meta.url))], {
    env: { ...process.env, SOCIAL_MEDIA_PROXY_PORT: "0", SOCIAL_MEDIA_UPSTREAM_PORT: String(upstream.address().port) },
  });
  t.after(() => proxy.kill());
  const [line] = await once(proxy.stdout, "data");
  const base = "http://" + line.toString().trim().split(" ").at(-1);
  const url = base + "/api/social/media/00000000-0000-0000-0000-000000000001";
  assert.equal((await fetch(base + "/api/settings")).status, 404);
  const head = await fetch(url, { method: "HEAD" });
  assert.equal(head.headers.get("content-length"), "4");
  assert.equal(head.headers.has("x-media-length"), false);
  const part = await fetch(url, { headers: { Range: "bytes=1-2" } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-length"), "2");
  assert.equal(part.headers.get("content-range"), "bytes 1-2/4");
  assert.equal(await part.text(), "bc");
  assert.equal(await (await fetch(url)).text(), "abcd");
});
