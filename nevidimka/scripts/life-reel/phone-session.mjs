// Pure conversation logic. The caller provides a private, serial job and transports.
import { randomUUID } from "node:crypto";

const MB = 1024 * 1024;
const types = new Map([
  ["video/mp4","mov"],["video/quicktime","mov"],["video/webm","matroska"],
  ["image/jpeg","jpeg_pipe"],["image/png","png_pipe"],
  ["audio/ogg","ogg"],["audio/mp4","mov"],["audio/mpeg","mp3"],["audio/wav","wav"],
]);

const tips = {
  short: "Клипы слишком короткие для паузы в речи. Добавь более длинное видео или фото.",
  duration: "Запиши голосовое длиной от 1 до 89 секунд.",
  "too-long": "Сократи запись до 89 секунд и 210 слов.",
  "no-speech": "Не удалось разобрать речь. Пришли новое голосовое без длинных пауз.",
  "voice-mismatch": "Текст сильно отличается от голоса. Исправь только ошибки распознавания или запиши голос заново.",
  size: "Итоговый файл слишком большой. Попробуй более короткую запись.",
  whisper: "Распознавание на ПК недоступно. Проверь локальную модель и пришли голосовое ещё раз.",
  media: "Файл не получилось прочитать. Пришли его заново как обычное видео, фото или голосовое.",
  transfer: "Не удалось получить файл. Попробуй отправить его ещё раз.",
  limit: "Пришли файл до 20 МБ. В Telegram можно уменьшить качество перед отправкой.",
  render: "Не удалось собрать видео. Напиши /status, чтобы вернуться к черновику.",
};

export function draft() {
  return { version: randomUUID(), clips: [], music: true, ready: false };
}

export function attachment(m) {
  const photo = m.photo?.at(-1);
  const item = m.voice || m.video || m.video_note || photo || m.audio || m.document;
  if (!item) return null;
  const mime = item.mime_type || "";
  const format = photo ? "jpeg_pipe" : m.video_note ? "mov" :
    m.voice ? "ogg" : types.get(mime);
  if (!format || !item.file_id) throw Error("media");
  const size = item.file_size;
  if (!Number.isSafeInteger(size) || size <= 0 || size > 20 * MB) throw Error("limit");
  const audio = Boolean(m.voice || m.audio || (m.document && mime.startsWith("audio/")));
  if (audio && (item.duration ?? 0) > 89) throw Error("duration");
  return { audio, format, size, file: item.file_id, id: item.file_unique_id };
}

export const intro = "Соберём вертикальный ролик с твоим голосом.\n\n" +
  "1. Пришли короткие видео или фото в нужном порядке, можно альбомом. До 20 МБ каждый, всего до 24 кадров и 150 МБ.\n" +
  "2. Запиши одно голосовое по-русски, лучше 15–45 секунд. Начни с того, что решил сделать, расскажи, что произошло, и чем закончился день.\n" +
  "3. Проверь текст и нажми «Смонтировать».\n\n" +
  "Файлы пройдут через Telegram. Слова распознаются на твоём ПК. Готовый MP4 вернётся сюда без публикации.\n" +
  "/status — черновик · /cancel — отменить";

function review(s, plan) {
  const buttons = [];
  const button = (text, key) => ({ text, callback_data: "reel:" + s.version + ":" + key });
  let text = "Кадров загружено — " + s.clips.length + " из 24.";
  if (s.voice) text += "\n\n" + s.voice.text;
  if (plan) {
    text += "\n\n" + plan.duration + " с · сцен — " + plan.scenes + " · музыка " + (s.music ? "включена" : "выключена");
    if (plan.repeats) text += "\nНекоторые фрагменты повторятся. Можно добавить ещё видео.";
    const used = new Set(plan.used || []);
    if (used.size && used.size < s.clips.length) text += "\nВ монтаж попадёт кадров — " + used.size + " из " + s.clips.length + ".";
    buttons.push([button("Смонтировать", "build")], [button(s.music ? "Убрать музыку" : "Добавить музыку","music")]);
  }
  if (s.voice) text += "\n\nДля правки титров пришли весь исправленный текст одним сообщением. Новое голосовое заменит запись.";
  if (!s.clips.length) text += "\nПришли видео или фото.";
  if (!s.voice) text += "\nДобавь ещё кадры или запиши одно голосовое.";
  return { text, buttons };
}

const changed = s => { s.version = randomUUID(); s.ready = false; };

async function prepare(state, io) {
  if (!state.voice || !state.clips.length) return;
  return io.prepare({ voice: state.voice.format, text: state.voice.text, take: state.voice.take,
    formats: state.clips.map(c => c.format), music: state.music });
}

// One update at a time. Never sends media until the current review is confirmed.
export async function edit(state, event, io) {
  const m = event.message || {};
  const say = (text, buttons) => io.say(text, buttons);
  async function display(plan) {
    const {text, buttons} = review(state,plan);
    await say(text,buttons);
  }
  try {
    if (event.callback) {
      const [prefix, version, action] = event.callback.split(":");
      if (prefix !== "reel" || version !== state.version || !state.voice || !state.clips.length)
        return say("Этот черновик уже изменился. Открой актуальный через /status.");
      if (action === "music") {
        state.music = !state.music;
        changed(state);
      } else if (action === "build") {
        await prepare(state,io);
        changed(state);
        await io.checkpoint();
        await say("Монтирую ролик на ПК. Когда проверю изображение и звук, пришлю MP4 сюда.");
        await io.render();
        state.ready = true;
        await io.checkpoint();
        return await io.deliver();
      } else return;
    } else if (m.text === "/result") {
      return state.ready ? await io.deliver() : say("Готового MP4 пока нет. Проверь /status.");
    } else if (m.text && !m.text.startsWith("/")) {
      if (!state.voice) return say("Сначала запиши голосовое. Затем можно будет исправить титры.");
      const text = m.text.trim().replace(/\s+/g," ");
      if (!text || text.length > 2300 || text.split(" ").length > 210) return say(tips["too-long"]);
      const candidate = { ...state, voice: { ...state.voice,text } };
      if (!state.clips.length) return say("Сначала добавь видео или фото, затем исправь текст.");
      const plan = await prepare(candidate,io);
      changed(state);
      state.voice = candidate.voice;
      return await display(plan);
    } else if (!["/status","/reel"].includes(m.text)) {
      const file = attachment(m);
      if (!file) return say("Пришли видео, фото или голосовое. Проверить черновик можно через /status.");
      if (file.id && [state.voice, ...state.clips].some(c => c?.id === file.id))
        return say("Этот файл уже в черновике. Посмотреть его можно через /status.");
      const sum = state.clips.reduce((n,c) => n+c.size,0) + (file.audio ? 0 : state.voice?.size || 0);
      if (sum+file.size > 150*MB || (!file.audio && state.clips.length >= 24))
        return say("Лимит черновика — 24 кадра и 150 МБ. Проверь /status или начни заново через /newreel.");
      const { format, id, size } = file;
      if (file.audio) {
        await say("Распознаю голос на ПК. Скоро покажу текст.");
        const result = await io.voice(file);
        state.voice = { format,id,size,text:result.text,take:result.take };
      } else {
        await io.clip(file,state.clips.length);
        state.clips.push({ format,id,size });
      }
      changed(state);
      if (event.more) return;
    }
    if (state.ready) return say("Ролик уже готов. /result — получить MP4 ещё раз. /newreel — начать следующий.");
    await display(await prepare(state,io));
  } catch (error) {
    if (error.message === "delivery") return say("Видео готово, но отправить не получилось. Повтори через /result.");
    if (!Object.hasOwn(tips,error.message)) throw error;
    await say(tips[error.message]);
  }
}

