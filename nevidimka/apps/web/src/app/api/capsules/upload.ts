import { execFile } from "node:child_process";
import type { CapsuleInput, CapsuleTerm } from "@nevidimka/db";
import sharp from "sharp";
import { validId } from "./responses";

const limit = 20 * 1024 * 1024;

function validVideo(data: Buffer): Promise<boolean> {
  if (data.toString("latin1", 4, 8) !== "ftyp") return Promise.resolve(false);
  return new Promise(resolve => {
    const probe = execFile("ffprobe", ["-v", "error", "-protocol_whitelist", "pipe", "-f", "mov",
      "-select_streams", "V:0", "-show_entries", "stream=codec_name,width,height", "-of", "csv=p=0", "pipe:0"],
      { windowsHide: true, timeout: 10000 }, (error, output) => {
        resolve(!error && /^h264,[1-9]\d*,[1-9]\d*$/.test(output.trim()));
      });
    probe.stdin?.on("error", () => resolve(false));
    probe.stdin?.end(data);
  });
}

type Rejection = { message: string; status: number };
const reject = (message: string, status = 400): Rejection => ({ message, status });

export async function readCapsule(req: Request): Promise<CapsuleInput | Rejection> {
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > limit + 65536) {
    return reject("Нужен запрос с указанным размером. Файл до 20 МБ.", 413);
  }
  if (!req.headers.get("content-type")?.startsWith("multipart/form-data;")) {
    return reject("Ожидается форма с письмом или файлом.", 415);
  }
  const form = await req.formData().catch(() => null);
  const id = form?.get("id");
  const term = form?.get("term");
  const text = form?.get("letter") ?? "";
  const file = form?.get("file");
  if (!form || !validId(id) || typeof term !== "string"
      || !["week", "month", "halfYear", "year"].includes(term)
      || typeof text !== "string" || text.length > 4000 || text.includes("\0")
      || [...form.keys()].some(key => !["id","term","letter","file"].includes(key) || form.getAll(key).length !== 1)) {
    return reject("Проверьте срок и письмо. Максимум 4000 символов.");
  }
  const input: CapsuleInput = { id, term: term as CapsuleTerm, letter: text.trim(), media: null };
  if (file == null) return input.letter ? input : reject("Напишите письмо или прикрепите файл.");
  if (!(file instanceof File) || !file.size) return reject("Файл пуст или повреждён.");
  if (file.size > limit) return reject("Выберите файл до 20 МБ.", 413);
  const data = Buffer.from(await file.arrayBuffer());
  if (file.type === "video/mp4" && await validVideo(data)) {
    input.media = { mime: "video/mp4", bytes: data };
  } else if (file.type === "image/jpeg" || file.type === "image/png") {
    try {
      const image = sharp(data, { limitInputPixels: 40000000 });
      if (file.type !== "image/" + (await image.metadata()).format) return reject("Формат фото не совпадает.");
      const bytes = await image.rotate().resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#fff" }).jpeg({ quality: 92 }).toBuffer();
      input.media = { mime: "image/jpeg", bytes };
    } catch {
      return reject("Не удалось прочитать фото. Выберите другой файл.");
    }
  } else {
    return reject("Нужен файл JPEG, PNG или MP4 с видео H.264.");
  }
  return input;
}
