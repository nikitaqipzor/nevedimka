import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { decodeRecording, DictationError } from "../src/app/api/ideas/incubator/dictation/transcribe.js";
import { requestTranscript, voiceLimit } from "../src/app/ideas/audio.js";

function decode(type: string, data: Uint8Array) {
  return decodeRecording(new Request("http://localhost/voice", {
    method: "POST", headers: { "content-type": type }, body: new Uint8Array(data),
  }));
}

function sound(seconds: number, format: string, codec: string) {
  return execFileSync("ffmpeg", [
    "-nostdin", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=16000",
    "-t", String(seconds), "-c:a", codec, "-b:a", "32k",
    ...(format === "mp4" ? ["-movflags", "frag_keyframe+empty_moov"] : []),
    "-f", format, "pipe:1",
  ], { windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
}

test("Диктовка Mini App принимает WebM, OGG и M4A, выдаёт моно WAV 16 кГц", async () => {
  for (const [mime, format, codec] of [
    ["audio/webm;codecs=opus", "webm", "libopus"],
    ["audio/ogg", "ogg", "libopus"],
    ["audio/mp4", "mp4", "aac"],
  ]) {
    const wav = await decode(mime, sound(1, format, codec));
    assert.equal(wav.subarray(0, 4).toString(), "RIFF");
    assert.equal(wav.readUInt32LE(4), wav.length - 8);
    assert.equal(wav.readUInt32LE(24), 16000);
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.readUInt32LE(wav.indexOf("data") + 4), wav.length - wav.indexOf("data") - 8);
  }
});

test("Диктовка отклоняет неаудио, подмену типа, тишину нулевой длины и превышение лимитов", async () => {
  const bad = (status: number) => (e: unknown) => e instanceof DictationError && e.status === status;
  await assert.rejects(decode("application/json", Buffer.from("{}")), bad(415));
  await assert.rejects(decode("audio/ogg", Buffer.from("not a voice note")), bad(422));
  await assert.rejects(decode("audio/wav", new Uint8Array()), bad(422));
  await assert.rejects(decode("audio/mp4", new Uint8Array(voiceLimit + 1)), bad(413));
  await assert.rejects(decode("audio/webm", sound(93, "webm", "libopus")), bad(413));
  const video = execFileSync("ffmpeg", [
    "-nostdin", "-v", "error", "-f", "lavfi", "-i", "color=size=32x32:rate=2",
    "-f", "lavfi", "-i", "sine=frequency=440", "-t", "1", "-c:v", "libvpx", "-c:a", "libopus",
    "-f", "webm", "pipe:1",
  ], { windowsHide: true });
  await assert.rejects(decode("audio/webm", video), bad(422));
});

test("Диктовка отправляет только звук и допускает повторное распознавание", async t => {
  const clip = new Blob(["audio"], { type: "audio/webm;codecs=opus" });
  const { signal } = new AbortController();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (path: string, init: RequestInit) => {
    calls++;
    assert.equal(path, "/api/ideas/incubator/dictation");
    assert.equal(init.method, "POST");
    assert.equal(init.signal, signal);
    assert.equal(init.body, clip);
    assert.deepEqual(init.headers, { "Content-Type": "audio/webm" });
    if (calls === 1) return Response.json({ message: "Попробуй позже." }, { status: 503 });
    return Response.json({ text: " Новая идея " });
  });
  await assert.rejects(requestTranscript(clip, signal), /Попробуй позже/);
  assert.equal(await requestTranscript(clip, signal), "Новая идея");
  assert.equal(calls, 2);
});
