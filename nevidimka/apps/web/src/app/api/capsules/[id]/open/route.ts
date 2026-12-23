import { openCapsule } from "@nevidimka/db";
import { type CapsuleParams, json, unavailable, validId, withOwner } from "../../responses";

export function POST(_req: Request, { params }: CapsuleParams) {
  return withOwner(async userId => {
    const { id } = await params;
    const capsule = validId(id) && await openCapsule(userId, id);
    return capsule ? json(capsule) : unavailable();
  });
}
