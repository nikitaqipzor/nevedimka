import http from "node:http";
import type { AddressInfo } from "node:net";

export interface MockTelegramCall {
  method: string;
  payload: Record<string, unknown>;
}

export function startMockTelegram(): Promise<{
  url: string;
  calls: MockTelegramCall[];
  failNextChannelMessage: (channelId: string) => void;
  denyUser: (telegramId: string) => void;
  close: () => Promise<void>;
}> {
  const calls: MockTelegramCall[] = [];
  let rejectedChannelId: string | undefined;
  const denied = new Set<string>();

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      const method = req.url?.split("/").pop() ?? "";
      let payload: Record<string, unknown> = {};
      try {
        const body = Buffer.concat(chunks);
        const contentType = req.headers["content-type"] ?? "";
        if (contentType.startsWith("multipart/form-data")) {
          const form = await new Response(body, { headers: { "content-type": contentType } }).formData();
          form.forEach((v, k) => { payload[k] = typeof v === "string" ? v : v.name; });
        } else if (body.length) payload = JSON.parse(body.toString());
      } catch {
        payload = {};
      }
      calls.push({ method, payload });
      res.setHeader("Content-Type", "application/json");
      if (method === "sendMessage" && rejectedChannelId && payload.chat_id === rejectedChannelId) {
        rejectedChannelId = undefined;
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, error_code: 400, description: "test send refused" }));
      } else if (method === "getMe") {
        res.end(JSON.stringify({ ok: true, result: { id: 1, is_bot: true, first_name: "Test", username: "test_bot" } }));
      } else if (method === "getChatMember") {
        const result = denied.has(String(payload.user_id)) ? { status: "member" } : { status: "administrator", can_post_messages: true };
        res.end(JSON.stringify({ ok: true, result }));
      } else {
        res.end(JSON.stringify({ ok: true, result: { message_id: 9001 } }));
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://localhost:${port}`,
        calls,
        denyUser: (telegramId) => { denied.add(telegramId); },
        failNextChannelMessage: (channelId) => { rejectedChannelId = channelId; },
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}
