import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { StoryMedia, StoryScene } from "@nevidimka/db";
import { runCommand } from "@nevidimka/video";
import { narrate, soundtrack, type Narration } from "./story-audio.js";
import { documentaryScore, speechBatch, type ShotTime } from "./story-neural.js";
import type { StoryTools } from "./story-director.js";

type LoadMedia = (ref: NonNullable<StoryScene["media"]>) => Promise<StoryMedia | null>;
const execute = promisify(execFile);
const localAudio = { narrate, soundtrack };
const formats: Record<string, string> = {
  "image/jpeg": "image2pipe", "video/mp4": "mov", "video/webm": "matroska", "audio/mp4": "mov",
  "audio/ogg": "ogg", "audio/webm": "matroska", "audio/mpeg": "mp3", "audio/wav": "wav",
};

function lines(text: string, width: number, limit: number) {
  const result: string[] = [];
  let line = "";
  let length = 0;
  for (const ch of Array.from(text.replace(/\s+/g, " ").trim())) {
    const weight = /[МЩШЖЮФW@]/.test(ch) ? 1.55 : /[ .,!iI:]/.test(ch) ? 0.52 : 1;
    if (length + weight > width) {
      const space = line.lastIndexOf(" ");
      const split = space > 0 && ch !== " " ? space + 1 : line.length;
      result.push(line.slice(0, split).trim());
      line = line.slice(split);
      length = line.length;
    }
    line += ch;
    length += weight;
  }
  result.push(line.trim());
  if (result.length > limit) result[limit - 1] = result[limit - 1].replace(/\s+\S*$/, "") + "…";
  return result.slice(0, limit).join("\n");
}

function captions(text: string, speech: Narration | undefined, seconds: number) {
  const groups: { pos: number; text: string }[] = [];
  for (const word of text.matchAll(/\S+/g)) {
    const last = groups.at(-1);
    if (!last || last.text.length + word[0].length > 46 || (last.text.length > 13 && /[.!?…][»”]?$/.test(last.text))) {
      groups.push({ pos: word.index!, text: word[0] });
    } else last.text += " " + word[0];
  }
  return groups.map(({ text: phrase, pos }, i) => ({
    text: lines(phrase, 23, 3),
    start: i ? speech?.cues.find(([at]) => at >= pos)?.[1] ?? (pos / text.length) * seconds : 0,
  }));
}

async function encodeScene(
  cwd: string, scenes: StoryScene[], index: number, media: StoryMedia | null,
  font: string, displayFont: string, warnings: Set<string>, effects: typeof localAudio,
  batch?: Awaited<ReturnType<typeof speechBatch>>
) {
  const scene = scenes[index], count = scenes.length, cut = scenes[0].cut;
  const card = index === 0 || index === count - 1;
  const args = ["-y", "-nostdin", "-v", "error", "-filter_complex_threads", "2"];
  const visual = media && !media.mime.startsWith("audio");
  const photo = media?.mime === "image/jpeg";
  let audio = false, remaining = 0, portrait = false;
  if (media) {
    const format = photo ? "jpeg_pipe" : formats[media.mime];
    if (!format || media.bytes.length > 20971520) throw new Error("Invalid story source");
    const input = ["-protocol_whitelist", "file", "-f", format];
    await writeFile(join(cwd, "input.bin"), media.bytes);
    const result = await runCommand("ffprobe", ["-v", "error", ...input, "-show_entries",
      "stream=codec_type,width,height:format=duration", "-of", "json", join(cwd, "input.bin")], 8000);
    const { streams, format: info } = JSON.parse(result.stdout) as {
      streams: { codec_type: string; width: number; height: number }[]; format: {duration?: string};
    };
    const video = streams.find(s => s.codec_type === "video");
    audio = !card && streams.some(s => s.codec_type === "audio");
    if ((!audio && !visual) || (visual && !video) || streams.some(s => s.width * s.height > 10000000)) {
      throw new Error("Invalid track");
    }
    portrait = !!video && video.width / video.height < 0.77 && video.width / video.height > 0.42;
    const start = photo ? 0 : scene.start ?? 0;
    const duration = Number(info.duration);
    if (start && duration && start >= duration) throw new Error("Invalid clip start");
    remaining = duration > start ? duration - start : 0;
    args.push("-threads", "2", ...input);
    if (start) args.push("-ss", String(start));
    args.push("-i", "input.bin");
    if (cut && audio && visual && cut.voice !== "none") {
      // A silent AAC track is common in phone clips. Keep all audible original sound.
      const voice = await execute("ffmpeg", ["-nostdin", "-hide_banner", ...input, "-ss", String(start),
        "-i", "input.bin", "-t", "13", "-vn", "-af", "volumedetect", "-f", "null", "-"],
        { cwd, timeout: 10000, windowsHide: true }).catch(() => null);
      const peak = voice?.stderr.match(/max_volume: ([-\d.]+) dB/)?.[1];
      if (peak && Number(peak) < -55) audio = false;
    }
  }

  // Keep live voices intact. Synthesize only titles, photos, silent footage and journal text.
  const room = Math.min(13, Math.floor(155 / (count - 2)));
  let speech: Narration | undefined;
  if (cut && cut.voice !== "none" && !audio && index < count - 1 && !scene.media?.mime.startsWith("audio/")) {
    const spoken = scene.text.startsWith("180 дней") ? scene.text.replace(/^180/, "Сто восемьдесят") : scene.text;
    try {
      speech = batch ? await batch(index,room-.8) : await effects.narrate(cwd, spoken, cut.voice, room - 0.8);
    } catch {
      warnings.add("Часть текста осталась в титрах. Проверьте голос Windows и длину реплик.");
    }
  }
  const target = speech ? Math.max(3.8, speech.duration + 0.9) :
    card ? 4 : audio ? Math.min(room, remaining || 7.5) : Math.min(room, Math.max(4, scene.text.length / 15));
  const seconds = cut ? Math.ceil(Math.max(3, target) * 24) / 24 : card ? 4 : 6;
  if (speech) args.push("-i", "speech.wav");
  else if (!audio) args.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");
  const sound = audio || !media ? "0:a" : "1:a";
  const isOpen = index === 0;
  const closing = scenes[count - 2].text.match(/[^.!?…]+[.!?…]*/gu)?.at(-1)?.trim();
  const quote = !scenes[0].direction && !!cut && card && !isOpen && closing && closing.length <= 58 &&
    !/^(Готово|В плане|Голосовая запись|Видео дня|Фото дня|Записей|В работе)/.test(closing);
  const label = quote ? "ИЗ ДНЕВНИКА" : scene.label.toUpperCase();
  const mark = scene.dayNo ? "ДЕНЬ " + String(scene.dayNo).padStart(2, "0") : "ЛИЧНЫЙ АРХИВ";
  const title = scene.text.startsWith("180 дней") && isOpen ? "180 дней,\nкоторые\nизменили меня"
    : lines(quote ? "«" + closing + "»" : scene.text, 16, 4);
  await Promise.all([
    writeFile(join(cwd, "label.txt"), scene.illustrated ? label+"  /  ИИ-ИЛЛЮСТРАЦИЯ" : label),
    writeFile(join(cwd, "title.txt"), title),
    writeFile(join(cwd, "mark.txt"), mark),
    writeFile(join(cwd, "detail.txt"), quote ? scenes[0].detail : scene.detail),
  ]);
  const draw = (file: string, size: number, color: string, y: number, x = "54", face = font) =>
    `drawtext=${face}textfile=${file}.txt:expansion=none:fontsize=${size}:line_spacing=7:` +
    `fontcolor=${color}:x=${x}:y=${y}:shadowcolor=black@0.55:shadowx=1:shadowy=2`;

  const filters: string[] = [];
  if (visual) {
    const source = "[0:v:0]setpts=PTS-STARTPTS,setsar=1";
    if (portrait) {
      filters.push(source + ",scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280[shot]");
    } else {
      filters.push(source + ",split=2[bg][main]",
        "[bg]scale=180:320:force_original_aspect_ratio=increase,crop=180:320,gblur=sigma=13,eq=brightness=-0.22,scale=720:1280[blur]",
        "[main]scale=720:1160:force_original_aspect_ratio=decrease:force_divisible_by=2[fit]",
        "[blur][fit]overlay=(W-w)/2:(H-h)*0.42[shot]");
    }
    const progress = `on/${Math.round(seconds * 24)}`;
    const move = index % 2 === 0 ? "1.075-0.07*" + progress : "1+0.07*" + progress;
    const motion = photo
      ? `scale=2160:3840,zoompan=z='${move}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${Math.round(seconds * 24)}:s=720x1280:fps=24`
      : `fps=24,${card ? "trim=end_frame=1," : ""}tpad=stop_mode=clone:stop_duration=${seconds}`;
    filters.push(`[shot]${motion},setsar=1,eq=contrast=1.04:saturation=0.94[print]`);
    // A static alpha ramp keeps type readable without a solid panel hiding the frame.
    const alpha = card ? "88+130*Y/H" : "max(0,210*(Y/H-0.51)/0.49)+max(0,145-640*Y/H)";
    filters.push("color=black:s=720x1280:r=24,format=yuva420p," +
      `geq=lum=16:cb=128:cr=128:a='${alpha}',trim=end_frame=1[shade]`,
      "[print][shade]overlay=eof_action=repeat[base]");
  } else {
    filters.push(`color=0x131b25:s=720x1280:r=24:d=${seconds},drawgrid=width=72:height=72:thickness=1:color=white@0.025[base]`);
  }
  const processAudio = speech ? (speech.speed===1?"":`atempo=${speech.speed},`)+"adelay=320:all=1,asetpts=N/SR/TB," : "";
  const level = batch && speech ? "volume=1.28," : "dynaudnorm=f=120:g=5:m=4:p=0.83,aresample=async=1:first_pts=0,";
  filters.push(`[${sound}:0]asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,` +
    processAudio + `apad,atrim=duration=${seconds},highpass=f=65,`+level+
    `apad,atrim=duration=${seconds},asetpts=N/SR/TB,` +
    `afade=t=in:d=0.04,afade=t=out:st=${seconds - 0.25}:d=0.25[a]`);
  let canvas = "base";
  if (media && !visual && audio) {
    filters.push("[0:a:0]asetpts=PTS-STARTPTS,showwaves=s=610x215:mode=cline:rate=24:colors=0xe2bc72[wave]",
      "[base][wave]overlay=55:360:eof_action=pass[voice]");
    canvas = "voice";
  }
  const graphics: string[] = [];
  if (card) {
    graphics.push(draw("label", 25, "0xffda8c", 387),
      "drawbox=x=54:y=444:w=82:h=4:c=0xeccb88:t=fill",
      draw("title", isOpen ? 68 : 56, "0xfff9ee", 502, "52", displayFont),
      draw("detail", 27, "0xf3eee3", 1026));
  } else {
    graphics.push(draw("mark", 24, "0xffda8c", 81), draw("label", 23, "0xfff9ee", 126));
    if (visual || audio) {
      const phrases = captions(scene.text, speech, seconds);
      const gap=speech?.gap;
      if(gap){
        const active=`gte(t,${gap.at})*lt(t,${gap.at+gap.seconds})`;
        graphics.push(`drawbox=x=70:y=1030:w=580:h=3:c=white@0.45:t=fill:enable='${active}'`,
          `drawtext=${font}text='●':fontsize=24:fontcolor=0xffda8c:x='61+580*(t-${gap.at})/${gap.seconds}':y=1022:enable='${active}'`);
        for(let t=0;t<gap.seconds;t++){
          await writeFile(join(cwd,"timer"+t+".txt"),"00:"+String(t).padStart(2,"0"));
          graphics.push(draw("timer"+t,30,"white",963,"555")+
            `:enable='gte(t,${gap.at+t})*lt(t,${gap.at+t+1})'`);
        }
      }
      for (const [i, phrase] of phrases.entries()) {
        await writeFile(join(cwd, "phrase" + i + ".txt"), phrase.text);
        const stop=phrases[i+1]?.start ?? seconds;
        const until=gap && phrase.start<gap.at ? Math.min(stop,gap.at) : stop;
        graphics.push(draw("phrase" + i, 40, "white", 920, "(w-text_w)/2") +
          `:enable='gte(t,${phrase.start})*lt(t,${until})'`);
      }
    } else {
      await writeFile(join(cwd, "quote.txt"), lines(scene.text, 21, 7));
      graphics.push("drawbox=x=54:y=352:w=74:h=4:c=0xeccb88:t=fill",
        draw("quote", 46, "0xfff9ee", 408, "54", displayFont), draw("detail", 25, "0xbfc6d2", 1050));
    }
  }
  graphics.push("format=yuv420p");
  if (!cut || isOpen || !visual) graphics.push("fade=t=in:d=0.28");
  if (!cut || index === count - 1) graphics.push(`fade=t=out:st=${seconds - 0.6}:d=0.6`);
  filters.push(`[${canvas}]${graphics.join(",")}[v]`);
  args.push("-filter_complex", filters.join(";"), "-map", "[v]", "-map", "[a]", "-t", String(seconds),
    "-threads", "3", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-maxrate", "1800k",
    "-bufsize", "2400k", "-c:a", "pcm_s16le", `${index}.mkv`);
  await execute("ffmpeg", args, { cwd, timeout: 38000, windowsHide: true });
  return {seconds,gap:speech?.gap,text:scene.text};
}

export async function renderStory(scenes: StoryScene[], load: LoadMedia, effects = localAudio,
  production?: { frames: Map<number,Buffer>; tools:StoryTools }) {
  if (scenes.length < 3 || scenes.length > 20) throw new Error("Invalid scene count");
  const cwd = await mkdtemp(join(tmpdir(), "story-"));
  try {
    const fontPath = [
      "C:/Windows/Fonts/segoeuib.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
      "/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    ].find(existsSync);
    if (fontPath) await copyFile(fontPath, join(cwd, "face.ttf"));
    const font = fontPath ? "fontfile=face.ttf:" : "font=Sans:";
    const display = ["C:/Windows/Fonts/georgia.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
      "/System/Library/Fonts/Supplemental/Georgia.ttf"].find(existsSync);
    if (display) await copyFile(display, join(cwd, "display.ttf"));
    const displayFont = display ? "fontfile=display.ttf:" : font;
    let skipped = 0, seconds = 0;
    const warnings = new Set<string>();
    const visuals = scenes.filter(s => s.illustrated || s.media?.mime.startsWith("image/") || s.media?.mime.startsWith("video/"));
    const times:ShotTime[]=[];
    const batch=production && await speechBatch(cwd,scenes,production.tools).catch(()=>{
      warnings.add("Нейросетевой голос недоступен. Использован резервный синтез.");
      return undefined;
    });
    function record(shot:Omit<ShotTime,"start">) {
      times.push({...shot,start:seconds});
      seconds+=shot.seconds;
    }
    const cut = scenes[0].cut;
    for (const [i, scene] of scenes.entries()) {
      const cover = cut && (i === 0 ? visuals[0] : i === scenes.length - 1 ? visuals.at(-1) : undefined);
      const ref = scene.media ?? (cover ? cover.media : undefined);
      const still=production?.frames.get(cover?scenes.indexOf(cover):i);
      if (ref || still) {
        const source = still ? {mime:"image/jpeg",bytes:still} : ref ? await load(ref) : null;
        if (source) {
          try {
            const timeline = cover && cover.start ? scenes.map((s, n) => n === i ? { ...s, start: cover.start } : s) : scenes;
            record(await encodeScene(cwd, timeline, i, source, font, displayFont, warnings, effects, batch));
            continue;
          } catch {
            // Keep the diary text if a clip is corrupt, unavailable or beyond its end.
          }
        }
        if (scene.media || scene.illustrated) skipped++;
      }
      record(await encodeScene(cwd, scenes, i, null, font, displayFont, warnings, effects,batch));
    }
    await writeFile(join(cwd, "cuts.txt"), scenes.map((_, i) => `file '${i}.mkv'\n`).join(""));
    let mix: string | undefined;
    if (cut?.music) {
      try { mix = production ? await documentaryScore(cwd,times,scenes[0].direction) : await effects.soundtrack(cwd, seconds); }
      catch { warnings.add("Фоновая музыка недоступна. Сохранены остальные звуковые дорожки."); }
    }
    const mux = async (compress: boolean) => {
      const budget = Math.floor(19 * 1024 * 1024 * 8 / seconds / 1000 - 136);
      const codec = compress ? ["-c:v", "libx264", "-threads", "3", "-preset", "veryfast",
        "-crf", "21", "-maxrate", budget + "k", "-bufsize", budget * 2 + "k"] : ["-c:v", "copy"];
      // Repair clock discontinuities at PCM joins before ducking the music.
      const clock="aresample=48000:async=1:first_pts=0,apad,atrim=duration="+seconds+",asetpts=N/SR/TB";
      const audio = mix ? ["-i", "music.wav", "-filter_complex", mix.replace("[0:a]","[0:a]"+clock+","),
        "-map", "0:v", "-map", "[mix]"] : ["-map", "0:v", "-map", "0:a", "-af", clock];
      await execute("ffmpeg", ["-y", "-nostdin", "-v", "error", "-f", "concat", "-safe", "1", "-i", "cuts.txt",
        ...audio, ...codec, "-c:a", "aac", "-b:a", "128k", "-map_metadata", "-1",
        "-movflags", "+faststart", "film.mp4"], { cwd, windowsHide: true, timeout: 180000 });
      return readFile(join(cwd, "film.mp4"));
    };
    let bytes = await mux(false).catch(async err => {
      if (!mix) throw err;
      warnings.add("Не удалось свести музыку. Фильм сохранён без неё.");
      mix = undefined;
      return mux(false);
    });
    if (bytes.length > 20971520) bytes = await mux(true);
    if (!bytes.length || bytes.length > 20971520) throw new Error("Invalid rendered size");
    return { bytes, skipped, warnings: [...warnings] };
  } finally {
    // Only disposable intermediates made by this invocation, never user files.
    await rm(cwd, { recursive: true, force: true });
  }
}
