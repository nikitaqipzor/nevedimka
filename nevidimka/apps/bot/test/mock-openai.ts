import http from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Minimal mock of the OpenAI Responses API. Inspects the system prompt
 * to detect which AI role is being called (each prompts/*.md file has a
 * distinct opening line) and returns a canned JSON response shaped to
 * match that role's zod schema.
 */
export function startMockOpenAi(options: {
  onCall?: (instructions: string, input: unknown) => void;
  shouldReject?: (instructions: string, input: unknown) => boolean;
} = {}): Promise<{ url: string; close: () => Promise<void> }> {
  function pickResponse(system: string): unknown {
    if (system.includes("наставник действий")) {
      return {
        first_step: "Открыть файл и написать первую функцию",
        subtasks: ["Набросать структуру", "Написать тесты"],
        note: "Не пытайся сделать идеально с первого раза",
      };
    }
    if (system.includes("планировщик дня")) {
      return {
        summary: "Никита, день 1 из 180. Сегодня закладываем основу. Главная задача — начать проект.",
        main_task: { title: "Настроить окружение проекта", estimate_minutes: 45, direction: "Создание" },
        additional_tasks: [{ title: "10 минут растяжки", estimate_minutes: 10, direction: "Тело" }],
        reasoning_note: "Начинаем мягко, чтобы не перегореть в первый день.",
      };
    }
    if (system.includes("режиме свободного диалога") || system.includes("AI-наставник")) {
      return { reply: "Понял. Главная задача сегодня — настроить окружение. Начни с малого шага." };
    }
    if (system.includes("контролёр приватности")) {
      return { flags: [] };
    }
    if (system.includes("ревьюер результата")) {
      return { completion_percent: 80, comment: "Хороший прогресс, основа заложена.", needs_clarification: false };
    }
    if (system.includes("стратег в системе")) {
      return {
        title: "Запустить личный проект дисциплины",
        description: "180-дневный путь построения продукта и здоровых привычек.",
        milestones: [
          { title: "MVP готов", target_day: 30 },
          { title: "Первые пользователи", target_day: 90 },
        ],
      };
    }
    if (system.includes("редактор текста")) {
      return {
        gentle: "Сегодня настроил окружение проекта. Один маленький, но настоящий шаг.",
        structured: "Итог дня:\n\nНастроил окружение проекта — небольшой, но реальный прогресс.",
        short: "Настроил окружение проекта.",
      };
    }
    throw new Error("mock-openai: unrecognized role system prompt: " + system.slice(0, 80));
  }

  const server = http.createServer((req, res) => {
    if (req.method !== "POST" || req.url !== "/v1/responses") {
      res.writeHead(404).end();
      return;
    }
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const payload = JSON.parse(body);
      let outputObj: unknown;
      try {
        const instructions = payload.instructions ?? "";
        const input: unknown = JSON.parse(payload.input);
        options.onCall?.(instructions, input);
        if (options.shouldReject?.(instructions, input)) {
          res.writeHead(400).end(JSON.stringify({ error: { code: "invalid_request_error" } }));
          return;
        }
        outputObj = pickResponse(instructions);
      } catch (err) {
        res.statusCode = 500;
        res.end(JSON.stringify({ type: "error", error: { message: (err as Error).message } }));
        return;
      }
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          id: "resp_test",
          object: "response",
          status: "completed",
          model: payload.model,
          output: [{ type: "message", role: "assistant", content: [
            { type: "output_text", text: JSON.stringify(outputObj) },
          ] }],
          usage: { input_tokens: 123, output_tokens: 45 },
        })
      );
    });
  });

  return new Promise((resolve) => {
    server.listen(0, () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://localhost:${port}/v1`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}
