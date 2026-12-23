import { useState } from "react";
import type { Scene, Take } from "@/lib/reelPlan";
import { useUrl } from "./media";

export async function analyse(file: File) {
  const url = URL.createObjectURL(file);
  const video = file.type.startsWith("video/");
  const el = video ? document.createElement("video") : new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(reject, 4000);
      const done = () => {
        clearTimeout(timeout);
        resolve();
      };
      el.onerror = () => {
        clearTimeout(timeout);
        reject();
      };
      if (el instanceof HTMLVideoElement) {
        el.muted = true;
        el.onloadedmetadata = () => {
          el.currentTime = Math.min(0.7, el.duration * 0.25);
        };
        el.onseeked = done;
      } else el.onload = done;
      el.src = url;
    });
    const c = document.createElement("canvas");
    c.width = 32;
    c.height = 24;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(el, 0, 0, 32, 24);
    const p = ctx.getImageData(0, 0, 32, 24).data;
    let green = 0,
      blue = 0,
      sun = 0,
      light = 0,
      hash = "";
    for (let i = 0; i < p.length; i += 4) {
      const [r, g, b] = [p[i], p[i + 1], p[i + 2]];
      if (g > r * 1.06 && g > b * 1.3) green++;
      if (b > r * 1.22 && b > g * 0.92) blue++;
      if (r > g * 1.25 && g > b * 1.3 && r > 120) sun++;
      light += r + g + b;
      if (i % 32 === 0) hash += r > p[i + 4] ? "1" : "0";
    }
    return {
      hash,
      label: [
        green > 170 ? "лес парк природа" : "",
        blue > 240 ? "небо море вода" : "",
        sun > 210 ? "закат" : "",
        light < 90000 ? "ночь" : "",
      ].join(" "),
    };
  } catch {
    return { hash: "", label: "" };
  } finally {
    el.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

export function Cut({
  scene,
  takes,
  index,
  update,
}: {
  scene: Scene;
  takes: Take[];
  index: number;
  update: (s: Partial<Scene>) => void;
}) {
  const file = takes[scene.shot].file;
  const url = useUrl(file);
  const [open, setOpen] = useState(false);
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const isVideo = file.type.startsWith("video/");
  const style = { objectPosition: (scene.focus ?? 0.5) * 100 + "% center" };
  const cls = "mx-auto aspect-[9/16] w-32 rounded-sm bg-black object-cover";
  return (
    <details className="mb-2 text-xs text-ink-dim" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer py-1 text-brass">
        {scene.manual ? "Закреплено" : "Проверить подбор"} · кадрирование
      </summary>
      {open && (
        <div className="space-y-2 py-2">
          {isVideo ? (
            <video
              src={url}
              key={url}
              style={style}
              className={cls}
              controls
              playsInline
              muted
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                setDuration(v.duration);
                v.currentTime = scene.start ?? 0;
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                setStart(v.currentTime);
                if (scene.end && v.currentTime >= scene.end && !v.paused) {
                  v.pause();
                  v.currentTime = scene.start || 0;
                }
              }}
            />
          ) : (
            <img alt={"Кадр " + (index + 1)} src={url} style={style} className={cls} />
          )}
          <label className="block">
            Фокус по горизонтали
            <input
              className="w-full accent-brass"
              type="range"
              min="0"
              max="1"
              step=".01"
              value={scene.focus ?? 0.5}
              onChange={(e) => update({ focus: +e.target.value })}
            />
          </label>
          {isVideo && (
            <>
              <div>
                От {(scene.start ?? 0).toFixed(1)} до {(scene.end ?? duration).toFixed(1)} с
              </div>
              <div className="flex justify-between">
                <button
                  className="p-2 text-brass"
                  disabled={start >= (scene.end ?? duration) - 0.1}
                  onClick={() => update({ start })}
                >
                  Начало здесь
                </button>
                <button
                  className="p-2 text-brass"
                  disabled={start <= (scene.start ?? 0) + 0.1}
                  onClick={() => update({ end: start })}
                >
                  Конец здесь
                </button>
              </div>
            </>
          )}
          <button
            className="py-1 text-brass"
            onClick={() => update({ focus: undefined, start: undefined, end: undefined, manual: false })}
          >
            Автообрезка
          </button>
          {takes.length > 1 && (
            <div>
              Другие кадры
              {takes.map((t, i) =>
                i === scene.shot ? null : (
                  <button
                    key={i}
                    className="block w-full truncate py-1 text-left"
                    onClick={() => update({ shot: i, start: undefined, end: undefined, focus: undefined })}
                  >
                    {i + 1}. {t.label}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      )}
    </details>
  );
}
