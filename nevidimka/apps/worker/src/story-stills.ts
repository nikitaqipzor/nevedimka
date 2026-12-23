import { execFile } from "node:child_process";
import { writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { StoryPlan, StoryTools } from "./story-director.js";

const run = promisify(execFile);
// Text to still life only. No uploads, external services, executable model
// definitions or user-controlled file paths. The English brief is never a command.
const generate = String.raw`
import json,sys,hashlib,torch
from diffusers import StableDiffusionXLPipeline
if not torch.cuda.is_available(): sys.exit(1)
pipe=StableDiffusionXLPipeline.from_pretrained(sys.argv[1],torch_dtype=torch.float16,variant="fp16",use_safetensors=True,local_files_only=True,add_watermarker=False)
pipe.to("cuda")
pipe.set_progress_bar_config(disable=True)
for frame in json.load(open("shots.json",encoding="utf8")):
    scene=frame["description"]
    salt=frame["variation"]+str(frame["repeat"]) if frame["repeat"] else ""
    seed=int(hashlib.sha256((scene+salt).encode()).hexdigest()[:8],16)
    shot=frame["variation"] or ["close documentary still life","quiet side view photograph","observational medium shot"][frame["index"]%3]
    prompt=shot+" of "+scene+", everyday objects only, provincial contemporary northern Russian town, available window light, subtle warm highlights, faded teal shadows, overcast, muted analog 35mm film, realistic detailed photograph, natural texture"
    negative="people, human, faces, hands, bodies, nudity, silhouettes, crowd, legible text, letters, words, logo, watermark, drawing, 3d render, painting, anime, oversaturated, fantasy, digital art, collage"
    image=pipe(prompt=prompt,negative_prompt=negative, generator=torch.Generator(device="cuda").manual_seed(seed),width=640,height=1088,num_inference_steps=21,guidance_scale=5.8).images[0]
    image.save("still-%d.jpg"%frame["index"],quality=95)
`;

// Generative lettering often imitates words incorrectly. Show the material,
// reflected light or reverse of the object, never try to reconstruct its text.
export function stillSubject(description: string) {
  if (/\b(?:cash|dollars?|banknotes?|money|bills?|currency)\b/i.test(description))
    return "a few worn metal coins on a scratched wooden tabletop in a shaft of late afternoon light";
  if (
    !/\b(signs?|signage|typeface|billboards?|typography|letters?|labels?|shopfront|storefront|logos?|printed|inscription|posters?|handwriting|advertis\w*|banner)\b/i.test(
      description,
    )
  )
    return description;
  const metal = description.match(/\b(copper|brass|metal|steel|aluminium)\b/i)?.[0];
  if (metal) return "macro detail of polished " + metal + " shapes on an old workbench, shiny brushed edges";
  if (/paper|page|notebook|book cover/i.test(description))
    return "macro detail of the spine of a closed notebook on a wooden desk";
  if (/neon|bulb|lamp|glow|illuminat/i.test(description))
    return "macro photograph of a single lit glass bulb with wiring on a brick wall at dusk";
  return "close up of evening reflections in a tall empty glass window, soft amber bokeh, shallow depth of field";
}

export function shotVariations(brief: StoryPlan["briefs"]) {
  const seen = new Map<string, number>();
  const angles = [
    "extreme macro detail",
    "overhead photograph",
    "wide low-angle view",
    "oblique close-up in silhouette",
  ];
  return brief.map(({ index, description }) => {
    const subject = stillSubject(description);
    const count = seen.get(subject) ?? 0;
    seen.set(subject, count + 1);
    return {
      index,
      description: subject,
      variation: count ? angles[(count - 1) % angles.length] : "",
      repeat: count,
    };
  });
}

export async function illustrate(plan: StoryPlan, cwd: string, tools: StoryTools) {
  const frames = new Map<number, Buffer>();
  const brief = plan.briefs.filter(
    (b) =>
      !plan.scenes[b.index].media &&
      !/\b(?:person|man|woman|boy|girl|child|human|teen|body|naked|nude|sex|porn|baby|face|portrait|skin|lingerie|people|violence|blood)\w*\b/i.test(
        b.description,
      ),
  );
  if (brief.length && tools.imagePython && tools.imageModel) {
    await writeFile(join(cwd, "shots.json"), JSON.stringify(shotVariations(brief)));
    await run(tools.imagePython, ["-I", "-B", "-c", generate, tools.imageModel], {
      cwd,
      timeout: 360000,
      windowsHide: true,
      maxBuffer: 2 ** 20,
    }).catch(() => null);
    for (const item of brief) {
      const bytes = await readFile(join(cwd, "still-" + item.index + ".jpg")).catch(() => null);
      if (bytes && bytes.length > 3000) {
        frames.set(item.index, bytes);
        plan.scenes[item.index].illustrated = true;
      }
    }
  }
  if (plan.scenes.slice(1, -1).some((s) => !s.media && !s.illustrated))
    plan.warnings.push("Для части записей нет иллюстраций. Эти эпизоды показаны текстом.");
  if (frames.size)
    plan.scenes.at(-1)!.detail =
      frames.size === plan.scenes.length - 2 ? "Иллюстрации созданы ИИ" : "Часть кадров создана ИИ";
  return frames;
}
