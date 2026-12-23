import { NextRequest, NextResponse } from "next/server";
import { getStoryMedia } from "@nevidimka/db";
import { requireSession } from "@/lib/session";
import { serveRange } from "@/lib/fileResponse";
import { storyId } from "../../book";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const { id } = await params;
  const source = req.nextUrl.searchParams.get("source");
  if (!storyId.test(id) || (source !== "entry" && source !== "export")) {
    return new Response(null, { status: 400 });
  }
  const file = await getStoryMedia(session.userId, id, source);
  if (!file) return new Response(null, { status: 404 });
  return serveRange(req, file.bytes.length, file.mime,
    (start, end) => new Uint8Array(file.bytes.subarray(start, end + 1)));
}

export const HEAD = GET;
