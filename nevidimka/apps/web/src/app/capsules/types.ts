import type { CapsuleEnvelope, listCapsules, openCapsule } from "@nevidimka/db";

type Serialized<T> = { [K in keyof T]: T[K] extends Date ? string : T[K] };
export type Envelope = Serialized<CapsuleEnvelope>;
export type Inbox = {
  items: Envelope[];
  choices: Serialized<Awaited<ReturnType<typeof listCapsules>>["choices"][number]>[];
};
export type Reading = Omit<NonNullable<Awaited<ReturnType<typeof openCapsule>>>, "item"> & { item: Envelope };

export function dateLabel(iso: string, timeZone: string, time = false) {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric", month: "long", year: "numeric", timeZone,
    ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(new Date(iso));
}
