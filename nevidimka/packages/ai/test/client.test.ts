// Tests for the AI client with a mocked transport. No network or database.
//
// Run: npx tsx --test test/client.test.ts

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { AiResponseParseError, callRole, estimateCostUsd, parseJsonResponse } from "../src/client.js";

function mockOpenAiConfig(t: TestContext) {
  const env = {
    OPENAI_API_KEY: "test-openai-key",
    OPENAI_BASE_URL: "http://127.0.0.1:4567/v1/",
    AI_MODEL: "gpt-4.1-mini",
  };
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
}

test("sends a stateless OpenAI Responses request and returns text and usage", async (t) => {
  mockOpenAiConfig(t);
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "http://127.0.0.1:4567/v1/responses");
    assert.equal(init.method, "POST");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer test-openai-key");
    assert.deepEqual(JSON.parse(String(init.body)), {
      model: "gpt-4.1-mini",
      instructions: "Верни JSON",
      input: '{"task":"test"}',
      max_output_tokens: 512,
      store: false,
    });
    return Response.json({
      status: "completed",
      output: [{ type: "reasoning" }, { type: "message", content: [
        { type: "output_text", text: '{"ok":' },
        { type: "output_text", text: "true}" },
      ] }],
      usage: {
        input_tokens: 1_000_000,
        input_tokens_details: { cached_tokens: 500_000 },
        output_tokens: 1_000_000,
      },
    });
  });

  const result = await callRole({ systemPrompt: "Верни JSON", input: { task: "test" }, maxTokens: 512 });
  assert.deepEqual(result, {
    raw: '{"ok":true}',
    tokensIn: 1_000_000,
    tokensOut: 1_000_000,
    costUsd: 1.85,
  });
});

test("uses the OpenAI default for an existing Claude model setting", async (t) => {
  mockOpenAiConfig(t);
  process.env.AI_MODEL = "claude-sonnet-5";
  const fetchMock = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.equal(JSON.parse(String(init.body)).model, "gpt-4.1-mini");
    return Response.json({
      status: "completed",
      output: [{ type: "message", content: [{ type: "output_text", text: "{}" }] }],
    });
  });

  await callRole({ systemPrompt: "Верни JSON", input: {} });
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("does not retry a quota error", async (t) => {
  mockOpenAiConfig(t);
  const fetchMock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: { code: "insufficient_quota" } }, { status: 429 })
  );
  await assert.rejects(callRole({ systemPrompt: "JSON", input: {} }), /HTTP 429 \(insufficient_quota\)/);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("does not retry an invalid JSON response body", async (t) => {
  mockOpenAiConfig(t);
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response("invalid JSON"));
  await assert.rejects(callRole({ systemPrompt: "JSON", input: {} }), /returned invalid JSON/);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("retries a transient server error without retrying an HTTP authentication error", async (t) => {
  mockOpenAiConfig(t);
  const fetchMock = t.mock.method(globalThis, "fetch", async () => {
    return new Response(null, { status: fetchMock.mock.callCount() === 0 ? 503 : 401 });
  });
  await assert.rejects(callRole({ systemPrompt: "JSON", input: {} }), /HTTP 401/);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test("rejects incomplete output but preserves its billed usage", async (t) => {
  mockOpenAiConfig(t);
  t.mock.method(globalThis, "fetch", async () => Response.json({
    status: "incomplete",
    output: [{ type: "message", content: [{ type: "output_text", text: '{"ok":true}' }] }],
    usage: { input_tokens: 20, output_tokens: 15 },
  }));
  await assert.rejects(callRole({ systemPrompt: "JSON", input: {} }), (err) => {
    assert.ok(err instanceof AiResponseParseError);
    assert.equal(err.tokensIn, 20);
    assert.equal(err.tokensOut, 15);
    return true;
  });
});

// --- cost estimation ------------------------------------------------------
test("gpt-4.1-mini uses standard and cached input prices separately", () => {
  assert.equal(estimateCostUsd("gpt-4.1-mini", 1_000_000, 1_000_000), 2);
  assert.equal(estimateCostUsd("gpt-4.1-mini", 1_000_000, 0, 1_000_000), 0.1);
  assert.equal(estimateCostUsd("gpt-4.1-mini", 0, 1_000_000), 1.6);
});

test("the dated GPT snapshot prices identically to the bare id", () => {
  assert.equal(
    estimateCostUsd("gpt-4.1-mini-2025-04-14", 500_000, 200_000),
    estimateCostUsd("gpt-4.1-mini", 500_000, 200_000)
  );
});

test("an unknown model uses the default model's approximate rate", () => {
  assert.equal(estimateCostUsd("gpt-example", 1_000_000, 1_000_000), 2);
});

test("cost scales linearly and input is cheaper than output", () => {
  const half = estimateCostUsd("gpt-4.1-mini", 500_000, 500_000);
  const full = estimateCostUsd("gpt-4.1-mini", 1_000_000, 1_000_000);
  assert.ok(Math.abs(full - half * 2) < 1e-9);

  const inputOnly = estimateCostUsd("gpt-4.1-mini", 1_000_000, 0);
  const outputOnly = estimateCostUsd("gpt-4.1-mini", 0, 1_000_000);
  assert.ok(inputOnly < outputOnly, "output tokens cost more than input tokens");
});

test("a zero-token call costs nothing", () => {
  assert.equal(estimateCostUsd("gpt-4.1-mini", 0, 0), 0);
});

// --- response JSON extraction --------------------------------------------
// Roles are prompted for JSON-only output, but models wrap it in fences or
// add a sentence around it often enough that this has to be tolerant. It
// must NOT be so tolerant that it silently accepts garbage — a wrong parse
// becomes fabricated plan data downstream.

test("parses a bare JSON object", () => {
  assert.deepEqual(parseJsonResponse('{"mainTask":"написать отчёт"}'), {
    mainTask: "написать отчёт",
  });
});

test("strips a ```json fence", () => {
  const raw = '```json\n{"completionPercent": 70}\n```';
  assert.deepEqual(parseJsonResponse(raw), { completionPercent: 70 });
});

test("strips a plain ``` fence with no language tag", () => {
  assert.deepEqual(parseJsonResponse('```\n{"ok":true}\n```'), { ok: true });
});

test("tolerates prose around a fenced block", () => {
  const raw = 'Вот результат:\n```json\n{"flags":[]}\n```\nГотово.';
  assert.deepEqual(parseJsonResponse(raw), { flags: [] });
});

test("extracts a balanced object when there is no fence but there is prose", () => {
  assert.deepEqual(parseJsonResponse('Конечно! {"energy": 4} — вот оценка.'), { energy: 4 });
});

test("parses a top-level array", () => {
  assert.deepEqual(parseJsonResponse('[{"title":"a"},{"title":"b"}]'), [
    { title: "a" },
    { title: "b" },
  ]);
});

test("a brace inside a string does not truncate extraction early", () => {
  // The balanced-region scanner has to respect quotes, or a task title
  // containing a brace would cut the object short.
  const raw = 'Ответ: {"note":"использовать {placeholder} в шаблоне","done":true}';
  assert.deepEqual(parseJsonResponse(raw), {
    note: "использовать {placeholder} в шаблоне",
    done: true,
  });
});

test("an escaped quote inside a string does not end the string early", () => {
  const raw = '{"note":"он сказал \\"да\\"","ok":true}';
  assert.deepEqual(parseJsonResponse(raw), { note: 'он сказал "да"', ok: true });
});

test("throws on text containing no JSON at all", () => {
  assert.throws(
    () => parseJsonResponse("Извините, не могу помочь с этим запросом."),
    /was not valid JSON/,
    "a refusal must surface as an error, not be silently swallowed"
  );
});

test("throws on a truncated object rather than returning partial data", () => {
  // Realistic under a low maxTokens: the model gets cut off mid-object.
  // Returning half a plan would be worse than failing.
  assert.throws(() => parseJsonResponse('{"mainTask":"написать отч'));
});

test("throws on an empty response", () => {
  assert.throws(() => parseJsonResponse(""));
  assert.throws(() => parseJsonResponse("   \n  "));
});
