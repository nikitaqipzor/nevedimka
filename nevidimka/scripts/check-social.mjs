import dotenv from "dotenv";
import { readSocialMediaSettings } from "@nevidimka/db";
import { instagramApiOrigin, socialDestinations } from "@nevidimka/shared-types";

dotenv.config({ path: ".env.x.local", quiet: true });
dotenv.config({ path: ".env.threads.local", quiet: true });
dotenv.config({ path: ".env.telegram.local", quiet: true });
dotenv.config({ path: ".env.instagram.local", quiet: true });
dotenv.config({ quiet: true });

async function probe(url, token) {
  try {
    const response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal: AbortSignal.timeout(10000), redirect: "error",
    });
    if (!response.ok) return { error: `HTTP ${response.status}` };
    return { data: await response.json() };
  } catch {
    return { error: "нет ответа от API" };
  }
}

async function checkTelegram() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return "бот не настроен";
  if (!/^\d+:[\w-]+$/.test(token)) return "неверный формат токена бота";
  const root = `https://api.telegram.org/bot${token}`;
  const bot = await probe(`${root}/getMe`);
  if (!bot.data?.ok || !bot.data.result?.id) return bot.error ?? "бот не подтверждён";
  const channel = process.env.TELEGRAM_CHANNEL_ID?.trim();
  if (!channel) return "бот доступен, канал задаётся в Mini App или серверном окружении";
  const params = new URLSearchParams({ chat_id: channel, user_id: String(bot.data.result.id) });
  const member = await probe(`${root}/getChatMember?${params}`);
  if (member.error) return `бот доступен, проверка канала вернула ${member.error}`;
  const role = member.data?.result;
  return role?.status === "creator" || (role?.status === "administrator" && role.can_post_messages)
    ? "бот доступен, право публикации в канале подтверждено"
    : "бот доступен, требуется право публикации в канале";
}

async function checkDestination(platform, destinations) {
  const destination = destinations.find((item) => item.platform === platform);
  if (!destination) return "подключение не настроено";
  const url = platform === "x" ? "https://api.x.com/2/users/me"
    : platform === "instagram"
      ? `${instagramApiOrigin(destination.loginMode)}/${destination.apiVersion}/${destination.accountId}?fields=id,username`
      : `https://graph.threads.com/v1.0/${destination.accountId}?fields=id,username`;
  const result = await probe(url, destination.token);
  if (result.error) return `проверка профиля вернула ${result.error}`;
  const identity = platform === "x" ? result.data?.data : result.data;
  if (!identity?.id) return "API не подтвердил профиль";
  return "профиль доступен, право отправки проверяется тестовой публикацией";
}

const destinations = socialDestinations(process.env);
const reports = await Promise.all([
  checkTelegram(), checkDestination("instagram", destinations), checkDestination("x", destinations), checkDestination("threads", destinations),
]);
for (const [index, label] of ["Telegram", "Instagram", "X", "Threads"].entries()) {
  console.log(`${label} — ${reports[index]}`);
}
console.log(readSocialMediaSettings(process.env)
  ? "HTTPS для видео — настройки заданы, внешний адрес нужно проверить с тестовым роликом"
  : "HTTPS для видео — не настроен");
