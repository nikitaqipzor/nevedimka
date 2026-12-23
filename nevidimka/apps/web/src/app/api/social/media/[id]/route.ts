import { realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { type NextRequest } from "next/server";
import { getSendingSocialVideo, readSocialMediaSettings, verifySocialMediaGrant } from "@nevidimka/db";
import { getStudioMedia } from "@nevidimka/db";
import { serveFileWithRange, serveRange } from "@/lib/fileResponse";

type RouteParams = { params: Promise<{ id: string }> };
const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

export async function GET(req: NextRequest, { params }: RouteParams): Promise<Response> {
  const settings = readSocialMediaSettings(process.env);
  if (!settings) return notFound();
  const { id } = await params;
  const userId = verifySocialMediaGrant(settings.secret, id, req.nextUrl.searchParams.get("grant"));
  if (!userId) return notFound();
  const delivery = await getSendingSocialVideo(userId, id);
  if (!delivery?.videoPath) {
    const media = await getStudioMedia(userId, id);
    if (!media) return notFound();
    return serveRange(req, media.bytes.length, media.mime,
      (start, end) => new Uint8Array(media.bytes.subarray(start, end + 1)));
  }

  const root = process.env.VIDEO_STORAGE_ROOT ?? join(process.cwd(), "storage", "video");
  const paths = await Promise.all([realpath(root), realpath(delivery.videoPath)]).catch(() => null);
  if (!paths) return notFound();
  const [rootPath, filePath] = paths;
  const inside = relative(rootPath, filePath);
  if (!inside || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) return notFound();
  return serveFileWithRange(req, filePath, "video/mp4");
}

export const HEAD = GET;
