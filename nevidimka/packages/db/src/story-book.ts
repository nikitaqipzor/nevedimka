import { createHash } from "node:crypto";
import { storyProgram } from "./story-series.js";
import type { StoryCut, StoryExport, StoryFilm, StoryItem, StoryScene, StorySources } from "./story.js";

export const storyId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function validStoryDay(day: unknown, today: string): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day) || day < "1900-01-01" || day > today) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === day;
}

function shift(day: string, offset: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function stamp(day: string) {
  return day.split("-").reverse().join(".");
}

function shorten(text: string, max = 120) {
  const chars = Array.from(text.trim().replace(/\s+/g, " "));
  return chars.length <= max ? chars.join("") : chars.slice(0, max - 1).join("").trimEnd() + "…";
}

const taskState: Record<string, string> = {
  planned: "В плане", done: "Готово", postponed: "Перенесено", in_progress: "В работе", partially_done: "Частично",
};

function describe(item: StoryItem) {
  if (item.source === "task") return `${taskState[item.status ?? ""] ?? "Задача"} · ${item.text}`;
  return item.text.trim() || (item.mime?.startsWith("audio") ? "Голосовая запись"
    : item.mime?.startsWith("image") ? "Фото дня" : item.mime?.startsWith("video") ? "Видео дня" : "Отчёт");
}

function counts(items: StoryItem[]) {
  return {
    days: new Set(items.map(i => i.day)).size,
    done: items.filter(i => i.status === "done").length,
    tasks: items.filter(i => i.source === "task").length,
    entries: items.filter(i => i.source !== "task").length,
  };
}

function facts(items: StoryItem[]) {
  const n = counts(items);
  return [n.tasks && `Готово ${n.done} из ${n.tasks}`, n.entries && `Записей ${n.entries}`].filter(Boolean).join(" · ");
}

function group(items: StoryItem[]) {
  const groups = new Map<string, StoryItem[]>();
  for (const item of items) {
    if (!groups.has(item.day)) groups.set(item.day, []);
    groups.get(item.day)!.push(item);
  }
  return [...groups].map(([day, rows]) => ({ day, rows }));
}

function highlight(rows: StoryItem[]) {
  const note = rows.find(i => ["entry", "report"].includes(i.source) && i.text.trim());
  const done = rows.find(i => i.status === "done");
  const first = note ?? done ?? rows.find(i => i.text.trim()) ?? rows[0];
  return shorten([describe(first), note && done && describe(done)].filter(Boolean).join(" · "), 180);
}

function summary(items: StoryItem[]) {
  const days = group(items);
  return {
    ...counts(items),
    moments: days.map(({ day, rows }) => ({ day, text: highlight(rows), facts: facts(rows) })),
  };
}

// Preserve the chronology and both endpoints. Within each interval a specific
// turning point matters more than another nearly identical training log.
function beat(text: string) {
  if (/впервые|первый раз|побед|получилось|смогл?а?(?![а-яё])|достиг|закончил|финиш|рекорд|удалось|решил[аи]? начать/iu.test(text)
      && !/не (?:получилось|удалось|смог|достиг)/iu.test(text)) return "Прорыв";
  if (/боюсь|страшн|страх|провал|не (?:получилось|получается|уда[ел]|смог|вышло)|сдался|тяжело|устал|сомнева|сорвал|больно|хотел[а]? бросить/iu.test(text)) return "Трудный день";
  if (/заново|решил|вернул|передумал|попробовал|изменил|понял|всё-таки|снова начал/iu.test(text)) return "Поворот";
  if (/помню|запомню|счаст|радост|горжусь|плакал|смеял|мечт|обнял|благодар/iu.test(text)) return "Важный момент";
  return "";
}

function sentence(text: string) {
  if (text.trim().length <= 105) return shorten(text, 105);
  const phrases = text.match(/[^.!?\n]+[.!?]*/gu) ?? [];
  return shorten(phrases.find(line => beat(line)) ?? phrases[0] ?? text, 105);
}

function selectScenes(items: StoryItem[], max: number) {
  const moments = group(items).flatMap(({ day, rows }) => {
    const media = rows.filter(i => i.mime);
    const key = rows.find(i => !i.mime && i.source !== "task" && beat(i.text));
    const story = key ? key.text : highlight(rows);
    return (media.length ? media : [undefined]).map(item => {
      const text = sentence(item?.text.trim() || story);
      const theme = beat(text);
      const score = Number(!!theme) * 10 + Number(!!item) * 5 + Number(rows.some(i => i.status === "done")) * 2
        + Number(/\d+\s*(км|мин|дней|раз|кг|%)/iu.test(text)) + Number(text.length > 25);
      return { day, rows, item, text, theme, score };
    });
  });
  if (moments.length <= max) return moments;
  const selected = [moments[0]];
  for (let index = 0; index < max - 2; index++) {
    const edge = (i: number) => 1 + Math.floor(i * (moments.length - 2) / (max - 2));
    const slice = moments.slice(edge(index), edge(index + 1));
    const rank = (m: typeof slice[number]) => m.score
      - (selected.some(s => m.text === s.text && !m.item) ? 8 : 0)
      - (selected.some(s => s.day === m.day) ? 3 : 0);
    selected.push(slice.reduce((best, m) => rank(m) > rank(best) ? m : best));
  }
  return [...selected, moments[moments.length - 1]];
}

export function makeStoryFilm(items: StoryItem[], end: string, kind: StoryFilm) {
  const long = kind === "documentary";
  const start = long ? shift(end, -179) : end.slice(0, 8) + "01";
  const period = items.filter(item => item.day >= start && item.day <= end);
  const title = long ? "180 дней, которые изменили меня" : "Месяц в кадре";
  const dates = stamp(start) + " — " + stamp(end);
  const selected = selectScenes(period, long ? 18 : 8);
  const n = counts(period);
  const scenes: StoryScene[] = [{ label: "Моя история", text: title, detail: dates }];
  selected.forEach(({ day, rows, item, text, theme }, index) => {
    const dayNo = 1 + (Date.parse(day) - Date.parse(start)) / 86400000;
    const chapter = index === 0 ? "Начало" : index === selected.length - 1 ? "Сейчас"
      : theme || (long ? "Глава " + Math.ceil(dayNo / 30) : "День " + dayNo);
    const label = chapter + "  /  " + stamp(day);
    const scene: StoryScene = { label, text, detail: facts(rows), dayNo };
    if (item?.mime && (item.source === "entry" || item.source === "report")) {
      scene.media = { id: item.id, source: item.source, mime: item.mime };
    }
    scenes.push(scene);
  });
  const first = selected.at(0), last = selected.at(-1);
  const finalLine = n.tasks ? `Завершено задач — ${n.done} из ${n.tasks}` : `Записей за период — ${n.entries}`;
  scenes.push({ label: "Итог", text: finalLine, detail: `Дней с записями и задачами — ${n.days}` });
  const caption = [title, dates, first && highlight(first.rows), last && first?.day !== last.day && highlight(last.rows),
    finalLine].filter(Boolean).join("\n").slice(0, 500);
  if (selected.length) scenes[0].cut = {
    voice: "Irina", music: true,
    edits: selected.map(({ text }, index) => ({ index, text, start: 0 })),
  };
  const fingerprint = createHash("sha256").update(JSON.stringify(["film-v2", kind, end, scenes])).digest("hex");
  return { start, end, title, ...n, caption, fingerprint, scenes };
}

// Accept edits only to the user's freshly reconstructed list. A client or a
// model cannot introduce a file reference, a path or an ffmpeg expression.
export function applyStoryCut(film: ReturnType<typeof makeStoryFilm>, value: unknown) {
  const cut = value as StoryCut;
  if (!cut || !["Irina", "Pavel", "none"].includes(cut.voice) || typeof cut.music !== "boolean" ||
      !Array.isArray(cut.edits) || !cut.edits.length || cut.edits.length > film.scenes.length - 2) return null;
  const used = new Set<number>();
  const edits: StoryCut["edits"] = [];
  for (const edit of cut.edits) {
    if (!edit || !Number.isInteger(edit.index) || edit.index < 0 || edit.index >= film.scenes.length - 2 ||
        used.has(edit.index) || typeof edit.text !== "string" || !edit.text.trim() || edit.text.length > 120 ||
        edit.text.includes("\0") || !Number.isInteger(edit.start) || edit.start < 0 || edit.start > 3600) return null;
    const source = film.scenes[edit.index + 1];
    if (edit.start && !/^(video|audio)\//.test(source.media?.mime ?? "")) return null;
    used.add(edit.index);
    edits.push({ index: edit.index, text: edit.text.trim().replace(/\s+/g, " "), start: edit.start });
  }
  const clean = { voice: cut.voice, music: cut.music, edits };
  const custom = JSON.stringify(clean);
  if (custom === JSON.stringify(film.scenes[0].cut)) return film;
  const scenes = [{ ...film.scenes[0], cut: clean }, ...edits.map(({ index, text, start }) =>
    ({ ...film.scenes[index + 1], text, start })), film.scenes.at(-1)!];
  const fingerprint = film.fingerprint + "." + createHash("sha256").update(custom).digest("hex");
  return { ...film, scenes, fingerprint };
}

export function buildStoryBook(
  sources: StorySources, today: string, end: string, missionId: string | null, jobs: StoryExport[]
) {
  const { items, missions } = sources;
  const mission = missions.find(m => m.id === missionId) ?? missions[0];
  const goalItems = mission ? items.filter(i => i.missionId === mission.id) : [];
  const day = items.filter(i => i.day === end);
  const week = items.filter(i => i.day >= shift(end, -6));
  const days = group(items);
  const comparison = days.length < 2 ? [] : [days[0], days[days.length - 1]].map(({ day, rows }) => ({
    day, text: highlight(rows), facts: facts(rows),
    photo: rows.find(i => i.source === "entry" && i.mime?.startsWith("image/"))?.id,
  }));
  const film = (kind: StoryFilm) => {
    const { scenes, ...result } = makeStoryFilm(items, end, kind);
    const job = jobs.find(j => j.fingerprint === result.fingerprint || j.fingerprint.startsWith(result.fingerprint + "."));
    const previous = jobs.find(j => !j.direction && j.kind === kind && j.end === end && j.status === "ready" && j.id !== job?.id);
    return { ...result, job, previous, cut: job?.cut ?? scenes[0].cut, scenes: scenes.slice(1, -1) };
  };
  const program = storyProgram(items,end);
  const goal = mission ? {
    ...mission, ...summary(goalItems),
    state: ({ active: "В работе", completed: "Цель достигнута", abandoned: "Остановлена",
      draft: "Черновик" } as Record<string, string>)[mission.status],
  } : null;
  return {
    today, end, start: shift(end, -179), weekStart: shift(end, -6),
    series: {
      fingerprint:program.fingerprint, tracks:program.tracks.map(({key,name})=>({
        key, name, job:jobs.find(j=>j.fingerprint===program.fingerprint+"-"+key),
      })),
    },
    day: { ...summary(day), items: day.map(i => ({ ...i, display: describe(i) })) },
    week: summary(week), comparison, goal, missions: missions.map(({ id, title }) => ({ id, title })),
    month: film("month"), documentary: film("documentary"),
    active: jobs.find(j => j.status === "queued" || j.status === "rendering"),
    days: days.map(({day}) => day),
  };
}

export type StoryBook = ReturnType<typeof buildStoryBook>;
