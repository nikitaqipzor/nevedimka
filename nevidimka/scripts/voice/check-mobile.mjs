// Standalone UI smoke test. All network calls are intercepted, including the Telegram bridge.
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const dist = resolve(process.argv[2], "web/.next");
const browser = await chromium.launch();
try {
  for (const [width, recording] of [[360, true], [320, false]]) {
    const page = await browser.newPage({
      viewport: { width, height: 690 }, isMobile: true, hasTouch: true,
    });
    page.setDefaultTimeout(7000);
    if (recording) await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const context = new AudioContext();
        const out = context.createMediaStreamDestination();
        const tone = context.createOscillator();
        tone.connect(out);
        tone.start();
        await context.resume();
        return out.stream;
      };
    });
    let requests = 0;
    const ideas = [];
    await page.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.href === "https://telegram.org/js/telegram-web-app.js") {
        return route.fulfill({ contentType: "text/javascript", body:
          'window.Telegram={WebApp:{initData:"fixture",platform:"android",ready(){},expand(){}}};' +
          (recording ? "" : "window.MediaRecorder=undefined; window.SpeechRecognition=class {};") });
      }
      if (url.origin !== "https://voice.invalid") return route.abort();
      const path = url.pathname;
      if (path === "/ideas") return route.fulfill({ path: join(dist, "server/app/ideas.html") });
      if (path.startsWith("/_next/static/")) return route.fulfill({ path: join(dist, path.slice(7)) });
      if (path === "/api/auth/miniapp") return route.fulfill({ json: {} });
      if (path === "/api/ideas") return route.fulfill({ json: { ideas } });
      if (path === "/api/ideas/incubator/dictation") {
        assert.match(request.headers()["content-type"], /^audio\//);
        assert.ok(request.postDataBuffer().length > 0);
        requests++;
        return requests === 1 ? route.fulfill({ status: 503, json: { message: "Повтори запрос" } })
          : route.fulfill({ json: { text: "Тест" } });
      }
      if (path === "/api/ideas/incubator") {
        assert.deepEqual(request.postDataJSON(), { action: "save", text: "Черновик Тест" });
        const idea = { text: "Черновик Тест", id: "example", createdAt: new Date().toISOString() };
        ideas.push(idea);
        return route.fulfill({ json: { idea, created: true } });
      }
      return route.abort();
    });
    await page.goto("https://voice.invalid/ideas");
    const button = name => page.getByRole("button", { name, exact: true });
    const input = page.getByLabel("Текст идеи");
    await input.fill("Черновик");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (recording) {
      await button("Надиктовать").tap();
      await button("Остановить").waitFor();
      await button("Отмена").tap();
      assert.equal(requests, 0);
      await button("Надиктовать").tap();
      await page.getByText(/Идёт запись · [1-9]/).waitFor();
      await button("Остановить").tap();
    } else {
      await page.getByText(/можно выбрать запись/).waitFor();
      assert.equal(await button("Надиктовать").count(), 0);
      await page.locator('input[type=file]').setInputFiles({
        name: "sample.m4a", mimeType: "application/octet-stream", buffer: Buffer.from("fixture"),
      });
    }
    assert.equal(requests, 0);
    await button("Распознать").tap();
    await page.getByText("Повтори запрос").waitFor();
    assert.equal(await input.inputValue(), "Черновик");
    await button("Распознать").tap();
    await page.getByText("Проверь текст перед сохранением.").waitFor();
    assert.equal(await input.inputValue(), "Черновик Тест");
    assert.equal(ideas.length, 0);
    await button("Сохранить идею").tap();
    await button("Скопировать").waitFor();
    assert.equal(ideas.length, 1);
    assert.equal(requests, 2);
    console.log("OK", width, recording ? "record + cancel" : "audio picker", "+ retry + preview + save");
    await page.close();
  }
} finally { await browser.close(); }
