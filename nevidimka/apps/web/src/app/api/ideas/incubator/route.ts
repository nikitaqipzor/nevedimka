import { NextRequest, NextResponse } from "next/server";
import { analyzeIncubatorIdea } from "@nevidimka/ai";
import {
  claimIncubatorReview, finishIncubatorReview, getUserById,
  listIncubatorReviews, planIncubatorTasks, saveIncubatorIdea,
} from "@nevidimka/db";
import { requireSession } from "@/lib/session";
import { incubatorAction, storageFailure } from "./actions";

const services = {
  analyzeIncubatorIdea, claimIncubatorReview, finishIncubatorReview,
  getUserById, planIncubatorTasks, saveIncubatorIdea,
};

function response({ body, status }: { body: unknown; status: number }) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  try {
    const reviewed = await listIncubatorReviews(session.userId);
    return response({ status: 200, body: { reviewed } });
  } catch {
    return response(storageFailure);
  }
}

export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  if (req.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return response({ status: 415, body: { code: "BAD_TYPE", message: "Ожидается JSON." } });
  }
  try {
    const body: unknown = await req.json().catch(() => null);
    return response(await incubatorAction(session.userId, body, services));
  } catch {
    return response(storageFailure);
  }
}
