import { NextRequest, NextResponse } from "next/server";
import { readReportFile } from "@nevidimka/db";
import { requireSession } from "@/lib/session";
import { serveRange } from "@/lib/fileResponse";
import { circleId } from "../../command";

export async function GET(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const room = req.nextUrl.searchParams.get("roomId");
  const report = req.nextUrl.searchParams.get("reportId");
  const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  if (!circleId(room) || !circleId(report)) return missing();
  const item = await readReportFile(session.userId,room,report);
  if (!item) return missing();
  return serveRange(req,item.bytes.length,item.mime,
    (start,end) => new Uint8Array(item.bytes.subarray(start,end+1)));
}

export const HEAD = GET;
