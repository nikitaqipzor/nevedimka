import { createHash } from "node:crypto";
import type { StoryItem, StoryScene } from "./story.js";

// Topic hints for Russian notes. When most photos support the same theme,
// the director also considers adjacent visual material from the period.
const themes = [
  [
    "family",
    "Близкие",
    "семья и отношения, голоса, память, разговоры",
    /^(пап(?:[аеуы]|ой|ин[а-я]*)$|мам(?:[аеуы]|ой|ин[а-я]*)$|отец|отц|матер|доч|сын|детств|родител|семь[яеию]|семейн|бабуш|дедуш|брат(?:а|у|ом|ья|ов)?$|сестр|муж$|жен[аеуыой]$|ребён|свадь|внук)/u,
  ],
  [
    "work",
    "Своё дело",
    "одно дело, ремесло, деньги, ошибки и результаты работы",
    /^(работ[аеыу]$|професси|проект|клиент|заказ(?:ы|ов|у|ам|чик[а-яё]*|а|ами)?$|зарплат|сделк|карьер|бизнес|продаж|прибыл|коллег|офис|цех|выручк|монтаж|начальник|договор[ауе]?$|ваканс|собеседован|смет|вывеск|логотип|предприним|подработ|предприяти|дизайн|зар(а|о)бот|станок|станк|плоттер|шрифт|витрин|табличк|материал|производств|покупател|тираж|букв|аванс|инструмент|смен[ауые]$|макет|плёнк|сдавал|приобрести|наклеил|оплат|доход|фасад|поставщик|продукт|продукци|фирм|директор|программист|стажёр|рабоч[еа]я$)/u,
  ],
  [
    "health",
    "В своём ритме",
    "спорт, самочувствие и изменения привычек",
    /^(тренир|пробеж|бег[ау]|бассейн|спорт|здоров|вес$|зарядк|самочувств|марафон|километр|приседа|проплыл|вынослив|забег|диет|восстанов|похуд)/u,
  ],
  [
    "study",
    "Учусь заново",
    "обучение и развитие нового навыка",
    /^(учусь|учил|учеб|учёб|курс|лекци|изуч|практик|навык|диплом|экзамен|университет|урок|семинар|преподава)/u,
  ],
  [
    "journey",
    "В пути",
    "путешествия, новые места и возвращение",
    /^(путешеств|поездк|отпуск|экскурс|вокзал|маршрут|аэропорт|чемодан|отел|перелёт|поход|палатк|экспедиц)/u,
  ],
  [
    "art",
    "Замысел",
    "творчество и работа над произведением",
    /^(нарисов|живопис|репетиц|выставк|концерт|мелоди|сочин|сценари|скульптур|этюд|гитар|творчес|спектак|премьер)/u,
  ],
] as const;

export interface StoryReel {
  key: string;
  name: string;
  focus: string;
  hits: number[];
}
export interface StoryProgram {
  overlap: number[];
  end: string;
  fingerprint: string;
  pool: StoryScene[];
  tracks: StoryReel[];
}

export function storyProgram(items: StoryItem[], end: string): StoryProgram {
  const start = Date.parse(end) - 179 * 86400000;
  const rows = items
    .filter((i) => i.day <= end && Date.parse(i.day) >= start)
    .sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
  const hash = createHash("sha256")
    .update(JSON.stringify(["series-v1", end, rows]))
    .digest("hex");
  const byDay = new Map<number, StoryScene[]>();
  for (const i of rows) {
    const dayNo = 1 + (Date.parse(i.day) - start) / 86400000;
    const note = i.text.replace(/\s+/gu, " ").trim();
    if (!note && !i.mime) continue;
    const text = i.source === "task" ? (i.status === "done" ? "Готово. " : "Задача. ") + note : note;
    const scene: StoryScene = {
      dayNo,
      label: i.day.split("-").reverse().join("."),
      detail: "",
      text: text.slice(0, 360),
    };
    if (i.mime && (i.source === "entry" || i.source === "report"))
      scene.media = { id: i.id, source: i.source, mime: i.mime };
    const group = byDay.get(dayNo) ?? [];
    group.push(scene);
    byDay.set(dayNo, group);
  }
  // Bound the snapshot but give every day representation, even on very busy days.
  const pool = [...byDay.values()].flatMap((group) =>
    group.sort((a, b) => Number(!!b.media) - Number(!!a.media) || b.text.length - a.text.length).slice(0, 3),
  );
  const tracks: StoryReel[] = [];
  for (const [key, name, focus, pattern] of themes) {
    const hits = pool.flatMap((r, i) =>
      r.text
        .toLowerCase()
        .split(/[^а-яё]+/u)
        .some((w) => pattern.test(w))
        ? [i]
        : [],
    );
    const days = new Set(hits.map((i) => pool[i].dayNo));
    if (days.size < Math.max(5, Math.ceil(byDay.size * 0.055))) continue;
    tracks.push({ key, name, focus, hits });
  }
  tracks.sort((a, b) => b.hits.length - a.hits.length);
  const selected: StoryReel[] = [];
  for (const track of tracks) {
    if (selected.length === 3) break;
    if (selected.some((t) => track.hits.filter((i) => t.hits.includes(i)).length > track.hits.length * 0.55))
      continue;
    selected.push(track);
  }
  if (!selected.length && pool.length)
    selected.push({
      key: "life",
      name: "Моя история",
      focus: "главная сквозная история дневника, что менялось со временем",
      hits: pool.map((_, i) => i),
    });
  const overlap = pool.flatMap((_, i) => (selected.filter((t) => t.hits.includes(i)).length > 1 ? [i] : []));
  return { end, fingerprint: hash, pool, tracks: selected, overlap };
}

export function storyEpisode(program: StoryProgram) {
  const track = program.tracks[0];
  if (!track || !program.pool.length) throw new Error("Empty documentary");
  const fingerprint = program.fingerprint + "-" + track.key;
  const scenes: StoryScene[] = [
    { label: track.name, text: track.name, detail: "", program, direction: track.key },
    program.pool[track.hits[0]],
    { label: "Итог", text: track.name, detail: "" },
  ];
  return { fingerprint, scenes };
}
