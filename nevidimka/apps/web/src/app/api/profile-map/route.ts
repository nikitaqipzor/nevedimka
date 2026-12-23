import {
  addProfileMapEntry, editProfileMapEntry, listProfileMap, removeProfileMapEntry,
} from "@nevidimka/db";
import { profileMapAiConfigured } from "@nevidimka/ai";
import { invalid, json, readBody, readFact, readRef, readSources, stale, withProfileSession } from "./common";

export function GET() {
  return withProfileSession(async (userId) =>
    json({ entries: await listProfileMap(userId), aiConfigured: profileMapAiConfigured() }));
}

export function POST(request: Request) {
  return withProfileSession(async (userId) => {
    const body = await readBody(request, ["category", "text", "sources"]);
    const fact = body && readFact(body);
    if (!fact) return invalid();
    const sources = body.sources === undefined ? undefined : readSources(body.sources);
    if (sources === null) return invalid();
    const entry = await addProfileMapEntry(userId, fact, sources);
    return entry ? json({ entry }, 201) : stale();
  });
}

export function PATCH(request: Request) {
  return withProfileSession(async (userId) => {
    const body = await readBody(request, ["id", "revision", "category", "text"]);
    const fact = body && readFact(body);
    const ref = body && readRef(body);
    if (!ref || !fact) return invalid();
    const entry = await editProfileMapEntry(userId, ref, fact);
    return entry ? json({ entry }) : stale();
  });
}

export function DELETE(request: Request) {
  return withProfileSession(async (userId) => {
    const body = await readBody(request, ["id", "revision"]);
    const ref = body && readRef(body);
    if (!ref) return invalid();
    return await removeProfileMapEntry(userId, ref) ? json({ ok: true }) : stale();
  });
}
