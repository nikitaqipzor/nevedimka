import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";

/** Stream media with byte ranges and optional HEAD requests. */
export async function serveFileWithRange(req: Request, filePath: string, contentType: string): Promise<Response> {
  const stats = await stat(filePath).catch(() => null);
  const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  if (!stats?.isFile() || !stats.size) return new Response(null, { status: 404, headers });

  return serveRange(req, stats.size, contentType, (start,end) =>
    Readable.toWeb(createReadStream(filePath, { start, end })) as ReadableStream);
}

export function serveRange(req: Request, size: number, contentType: string, body: (start:number,end:number)=>BodyInit): Response {
  const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Type", contentType);
  let start = 0;
  let end = size - 1;
  const range = req.headers.get("range");
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(Number(match[2]), end);
    } else if (match?.[2] && Number(match[2]) > 0) {
      start = Math.max(0, size - Number(match[2]));
    } else {
      start = size;
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  }
  headers.set("Content-Length", String(end - start + 1));
  // Next strips Content-Length from streamed App Router responses.
  headers.set("X-Media-Length", String(end - start + 1));
  const stream = req.method === "HEAD" ? null : body(start, end);
  return new Response(stream, { status: range ? 206 : 200, headers });
}
