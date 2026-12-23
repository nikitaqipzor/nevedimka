import { capsuleMedia } from "@nevidimka/db";
import { serveRange } from "@/lib/fileResponse";
import { type CapsuleParams, unavailable, validId, withOwner } from "../../responses";

export function GET(request: Request, { params }: CapsuleParams) {
  return withOwner(async userId => {
    const { id } = await params;
    const content = validId(id) && await capsuleMedia(userId, id);
    if (!content) return unavailable();
    const response = serveRange(request, content.media.length, content.mime,
      (start, end) => new Uint8Array(content.media.subarray(start, end + 1)));
    response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
    return response;
  });
}

export const HEAD = GET;
