export type Scene = { text: string; shot: number; source?:string; manual?:boolean; start?:number; end?:number; focus?:number };
export type Take = { file: File; label: string };
export const uploadLimit = 150 * 1024 * 1024;
export const shotLimit = 24;
export const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

const themes = [
  /беж|бег|спорт|стадион|тренир|пробеж|run|gym/,
  /ботин|кроссов|шнур|обув|sneaker|shoe/,
  /телефон|экран|лент[уеыа]|смартфон|phone/,
  /выш|двер|подъезд|порог|выход|door/,
  /пёс|песик|собак|такс[ауыео]|щен|dog/,
  /парк|дерев|лес|природ|park/,
  /дорог|улиц|остановк|автобус|переход|street|bus/,
  /запис|блокнот|дневник|тетрад|писа|book/,
  /мор[еяю]|волны|небо|вод[аеыу]|пляж|ocean/,
  /кофе|кухн|завтрак|чай|coffee/,
  /работ|проект|офис|компьют|ноутбук|work/,
  /вечер|закат|ночь|night/,
  /утр[оаеу]|рассвет|morning/,
];

function keys(s: string) {
  const norm = s.toLowerCase().replaceAll("_", " ");
  const tokens = norm.match(/[а-яёa-z]{4,}/g) ?? [];
  return new Set([
    ...themes.flatMap((re, i) => (re.test(norm) ? ["#" + i] : [])),
    ...tokens.map((w) => w.slice(0, 5)),
  ]);
}

// Retain chronology, even if a later sentence would make a stronger hook.
export function draftLines(facts: string[], title: string) {
  const opener = title.trim().replace(/\s+/g, " ");
  const seen = new Set<string>();
  const lines = [opener, ...facts.flatMap((f) => f.split(/\n+|(?<=[.!?…])\s+/u))]
    .map((s) =>
      s
        .trim()
        .replace(/^[-•*]\s+/, "")
        .replace(/\s+/g, " "),
    )
    .filter((s) => {
      const key = s.toLowerCase().replace(/[.!?…]+$/, "");
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((s) => (/[.!?…]$/.test(s) ? s : s + "."));
  // Keep context and negation together. Break long lines at natural pauses.
  return lines.flatMap((s) => {
    const parts = s.split(/(?<=[,;])\s+/);
    const result: string[] = [];
    let current = "";
    for (const part of parts) {
      if (current && wordCount(current + " " + part) > 10) {
        result.push(current);
        current = "";
      }
      current = [current, part].filter(Boolean).join(" ");
    }
    if (current) result.push(current);
    return result;
  });
}

// Extract a short narrative without adding a claim that was not in the diary.
// Preserve the beginning and ending, then favour obstacles, actions and results.
export function shortStory(lines: string[]) {
  if (lines.length <= 24 && wordCount(lines.join(" ")) <= 105) return lines;
  const rank = lines
    .map((text, index) => {
      let score = index === 0 || index === lines.length - 1 ? 20 : 0;
      if (/\d|первый|впервые|минут|километр|дней/i.test(text)) score += 3;
      if (/трудн|страшн|не смог|устал|хотел бросить|однако|но /i.test(text)) score += 3;
      if (/удалось|получил|решил|смог|сделал|закончил|попроб|завтра|планирую/i.test(text)) score += 4;
      return { index, score, length: wordCount(text) };
    })
    .sort((a, b) => b.score - a.score);
  const chosen = new Set<number>();
  let remaining = 105;
  for (const item of rank) {
    if (item.length > remaining || chosen.size >= 24) continue;
    chosen.add(item.index);
    remaining -= item.length;
  }
  return chosen.size ? lines.filter((_, i) => chosen.has(i)) : lines;
}

export function matchShots(lines: string[], labels: string[]): Scene[] {
  const tags = labels.map(keys);
  const used = labels.map(() => 0);
  let previous = -1;
  return lines.map((text) => {
    const words = keys(text);
    let best = -Infinity,
      shot = 0;
    tags.forEach((tag, i) => {
      if(!labels[i] && labels.some(Boolean)) return;
      const common = [...words].filter((k) => tag.has(k)).length;
      const score = common * 5 - used[i] - (previous === i ? 6 : 0);
      if (score > best) {
        best = score;
        shot = i;
      }
    });
    previous = shot;
    if (tags.length) used[shot]++;
    return { text, shot };
  });
}

// A fictional sample. These lines are never mixed into a personal draft.
export const example: Scene[] = [
  [6, "Сегодня меня на пробежке обогнала такса."],
  [5, "Она даже не бежала."],
  [4, "Я решил изменить свою жизнь за сто восемьдесят дней."],
  [0, "Вчера поставил кроссовки поперёк двери."],
  [1, "А утром уже полчаса листал ленту."],
  [0, "Встал за зарядкой и споткнулся о них."],
  [2, "Ладно, думаю, хотя бы зашнурую."],
  [3, "А раз обулся, можно и выйти."],
  [4, "До парка отсюда две остановки."],
  [5, "На первой я уже ловил воздух ртом."],
  [6, "Вот тут мы с ней и познакомились."],
  [7, "Вернулся и открыл дневник."],
  [5, "Написал, что опять не добежал."],
  [7, "Зачеркнул. Оставил четыре слова."],
  [3, "День первый. Я вышел."],
  [4, "Завтра попробую до второй остановки."],
  [0, "Кроссовки снова поперёк двери."],
].map(([shot, text]) => ({ shot: Number(shot), text: String(text) }));
