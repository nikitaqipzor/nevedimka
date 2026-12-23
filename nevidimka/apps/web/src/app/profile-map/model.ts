import type { ProfileMapCategory, ProfileMapChange, ProfileMapEntry, ProfileMapRef } from "@nevidimka/db";
import { ApiError } from "../../lib/apiClient";

export type Category = ProfileMapCategory;
export type Entry = Omit<ProfileMapEntry, "recordedAt"> & { recordedAt: string };
export type Change = Omit<ProfileMapChange, "recordedAt"> & { recordedAt: string };

export const endpoint = "/api/profile-map";
export const topics = {
  interests: ["Интересы", "К чему хочется возвращаться в свободное время?"],
  skills: ["Навыки", "Что теперь получается без подсказок?"],
  achievements: ["Достижения", "Какой результат хочется запомнить?"],
  values: ["Ценности", "Что важно сохранить даже в трудный день?"],
  ambitions: ["Амбиции", "Чего хочется достичь через год?"],
  learning: ["Стиль обучения", "Как тебе легче освоить что-то новое?"],
  decisions: ["История решений", "Каким было решение и к чему оно привело?"],
  productivity: ["Условия продуктивности", "Когда и в какой обстановке легче сосредоточиться?"],
} satisfies Record<Category, [string, string]>;
export const categories = Object.keys(topics) as Category[];

export function reference({ id, revision }: Entry): ProfileMapRef {
  return { id, revision };
}

export function message(error: unknown) {
  return error instanceof ApiError ? error.message : "Нет ответа от сервера. Проверь соединение и повтори попытку.";
}

const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});
export function displayDate(value: string) {
  return dateFormat.format(new Date(value));
}
