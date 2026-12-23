import { NextRequest, NextResponse } from "next/server";
import { getLatestVideoRender, getVideoAsset, getVideoRender } from "@nevidimka/db";
import { serveFileWithRange } from "@/lib/fileResponse";
import { requireSession } from "@/lib/session";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: RouteParams): Promise<Response> {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const { id } = await params;

  const asset = await getVideoAsset(session.userId, id);
  if (!asset) return NextResponse.json({ code: "NOT_FOUND" }, { status: 404 });

  const variant = req.nextUrl.searchParams.get("variant") ?? "preview";

  if (variant === "cover") {
    const preview = await getLatestVideoRender(session.userId, id, "preview");
    if (!preview?.coverPath) return NextResponse.json({ code: "NOT_FOUND" }, { status: 404 });
    return serveFileWithRange(req, preview.coverPath, "image/jpeg");
  }

  const kind = variant === "final" ? "final" : "preview";
  const renderId = req.nextUrl.searchParams.get("render");
  if (renderId !== null && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(renderId)) {
    return NextResponse.json({ code: "NOT_FOUND" }, { status: 404 });
  }
  const render = renderId
    ? await getVideoRender(session.userId, renderId)
    : await getLatestVideoRender(session.userId, id, kind);
  if (!render || render.videoAssetId !== id || render.kind !== kind) {
    return NextResponse.json({ code: "NOT_FOUND" }, { status: 404 });
  }

  return serveFileWithRange(req, render.storagePath, "video/mp4");
}
