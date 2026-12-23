import { createServer, request } from "node:http";

const port = Number(process.env.SOCIAL_MEDIA_PROXY_PORT ?? 3948);
const upstreamPort = Number(process.env.SOCIAL_MEDIA_UPSTREAM_PORT ?? 3947);
const mediaPath = /^\/api\/social\/media\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

createServer((incoming, response) => {
  const path = incoming.url ?? "";
  if (!["GET", "HEAD"].includes(incoming.method) || !mediaPath.test(path.split("?", 1)[0])) {
    response.writeHead(404).end();
    return;
  }
  const headers = incoming.headers.range ? { range: incoming.headers.range } : {};
  const upstream = request({ hostname: "127.0.0.1", port: upstreamPort, path, method: incoming.method, headers }, (media) => {
    const outgoing = { ...media.headers };
    const length = outgoing["x-media-length"];
    delete outgoing["x-media-length"];
    if ([200, 206].includes(media.statusCode) && !outgoing["content-encoding"] &&
        typeof length === "string" && /^[1-9]\d*$/.test(length) && Number.isSafeInteger(Number(length))) {
      delete outgoing["transfer-encoding"];
      outgoing["content-length"] = length;
    }
    response.writeHead(media.statusCode ?? 502, outgoing);
    media.pipe(response);
  });
  upstream.setTimeout(30_000, () => upstream.destroy());
  upstream.on("error", () => {
    if (response.headersSent) response.destroy();
    else response.writeHead(502).end();
  });
  response.on("close", () => upstream.destroy());
  upstream.end();
}).listen(port, "127.0.0.1", function () {
  console.log(`Media proxy listening on 127.0.0.1:${this.address().port}`);
});
