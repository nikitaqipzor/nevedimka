import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import sharp from "sharp";
import { readCapsule } from "../src/app/api/capsules/upload.js";
import { dateLabel } from "../src/app/capsules/types.js";

const id = "00000000-0000-4000-8000-000000000001";
function request(data: Record<string, string | File>, length?: number) {
  const form = new FormData();
  form.append("id", id);
  form.append("term", data.term as string ?? "week");
  for (const [name, value] of Object.entries(data)) if (name !== "term") form.append(name, value);
  const req = new Request("https://mini.example/api/capsules", { method: "POST", body: form });
  req.headers.set("content-length", String(length ?? 2000));
  return req;
}

test("четыре календарных срока, письмо без вложения и вывод в зоне отправки", async () => {
  for (const term of ["week", "month", "halfYear", "year"]) {
    assert.deepEqual(await readCapsule(request({ letter: "  Привет!  ", term })),
      { id, letter: "Привет!", media: null, term });
  }
  assert.match(dateLabel("2028-02-29T23:00:00Z", "Asia/Tokyo", true), /1 марта 2028.*08:00/);
});

test("пустая форма, подмена владельца, срока, размера и MIME отклоняются", async () => {
  for (const input of [
    request({ letter: " " }), request({ letter: "п".repeat(4001) }), request({ letter: "x\0" }),
    request({ letter: "x", userId: "other" }), request({ letter: "x", term: "day" }),
    request({ letter: "x", id }), request({ letter: "x" }, 22 * 1024 * 1024),
    request({ file: new File(["invalid"], "a.png", { type: "image/png" }) }),
    request({ file: new File(["invalid"], "a.mp4", { type: "video/mp4" }) }),
  ]) assert.ok("message" in await readCapsule(input));
});

test("фото без текста нормализуется в JPEG без EXIF", async () => {
  const png = await sharp({ create: { width: 32, height: 24, channels: 3, background: "red" } })
    .withExif({ IFD0: { Artist: "PRIVATE" } }).png().toBuffer();
  const file = new File([new Uint8Array(png)], "private.png", { type: "image/png" });
  const result = await readCapsule(request({ file }));
  assert.ok("media" in result && result.media);
  assert.equal(result.media.mime, "image/jpeg");
  const image = await sharp(result.media.bytes).metadata();
  assert.equal(image.format, "jpeg");
  assert.equal(image.exif, undefined);
});

test("проверка H.264 по содержимому MP4", async () => {
  const bytes = execFileSync("ffmpeg", ["-v","error","-f","lavfi","-i","color=size=32x32",
    "-frames:v","2","-c:v","libx264","-movflags","frag_keyframe+empty_moov","-f","mp4","pipe:1"]);
  const file = new File([new Uint8Array(bytes)], "clip.mp4", { type: "video/mp4" });
  const result = await readCapsule(request({ file, letter: "проверка" }));
  assert.ok("media" in result && result.media);
  assert.equal(result.media.mime, "video/mp4");
  assert.deepEqual(result.media.bytes, bytes);
});
