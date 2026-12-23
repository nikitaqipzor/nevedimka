import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { MemorySessionStorage, session, type StorageAdapter } from "grammy";
import type { SessionData } from "./types.js";

/** Restart-safe storage for a single bot process. */
export class FileSessionStorage implements StorageAdapter<SessionData> {
  constructor(private readonly directory: string) {}

  private path(key: string): string {
    return join(this.directory, createHash("sha256").update(key).digest("hex") + ".json");
  }

  async read(key: string): Promise<SessionData | undefined> {
    try {
      return JSON.parse(await readFile(this.path(key), "utf8")) as SessionData;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  }

  async write(key: string, value: SessionData): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const target = this.path(key);
    const temp = target + "." + randomUUID() + ".tmp";
    try {
      // Resolve the database user again in the next update after a restart.
      const { userId: _userId, ...state } = value;
      await writeFile(temp, JSON.stringify(state), { mode: 0o600, flag: "wx" });
      await rename(temp, target);
    } catch (error) {
      await rm(temp, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}

let currentStorage: StorageAdapter<SessionData> = new MemorySessionStorage<SessionData>();

export function configureSessionStorage(directory: string): void {
  currentStorage = new FileSessionStorage(directory);
}

export const sessionStorage: StorageAdapter<SessionData> = {
  read: (key) => currentStorage.read(key),
  write: (key, value) => currentStorage.write(key, value),
  delete: (key) => currentStorage.delete(key),
};

export function initialSession(): SessionData {
  return { awaiting: undefined };
}

export const sessionMiddleware = session({
  initial: initialSession,
  storage: sessionStorage,
});

/**
 * Telegram private-chat IDs are numerically identical to the user's
 * Telegram ID, and grammy's default session key for private chats is the
 * chat ID as a string — so this is the same key the middleware itself
 * would compute for an incoming update from that user. Jobs use this to
 * write "awaiting" state before proactively sending a message.
 */
export function sessionKeyForTelegramId(telegramId: string): string {
  return telegramId;
}

export async function readSession(telegramId: string): Promise<SessionData> {
  const existing = await sessionStorage.read(sessionKeyForTelegramId(telegramId));
  return existing ?? initialSession();
}

export async function writeSession(telegramId: string, data: SessionData): Promise<void> {
  await sessionStorage.write(sessionKeyForTelegramId(telegramId), data);
}
