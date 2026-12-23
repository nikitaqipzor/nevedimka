export const themes = ["light", "premium", "live"] as const;
export type Theme = (typeof themes)[number];
export type Phase = "dawn" | "day" | "dusk" | "night";
export type Weather = "snow" | "rain" | "clear";

export interface Appearance {
  theme: Theme;
  time: Phase | "auto";
  weather: Weather;
  animate: boolean;
}

export const defaults: Appearance = { theme: "premium", time: "auto", weather: "snow", animate: true };

// The account number only separates local visual preferences. It grants no access.
export function appearanceKey(account?: number) {
  const suffix = account && Number.isSafeInteger(account) && account > 0 ? account : "device";
  return "nevidimka.appearance.v1." + suffix;
}

export function readAppearance(raw: string | null): Appearance {
  try {
    const data = JSON.parse(raw ?? "null");
    if (!data || !themes.includes(data.theme)) return defaults;
    return {
      theme: data.theme,
      time: ["auto", "dawn", "day", "dusk", "night"].includes(data.time) ? data.time : defaults.time,
      weather: ["snow", "rain", "clear"].includes(data.weather) ? data.weather : defaults.weather,
      animate: typeof data.animate === "boolean" ? data.animate : defaults.animate,
    };
  } catch {
    return defaults;
  }
}

export function phaseFor({ theme, time }: Appearance, hour: number): Phase {
  if (theme === "light") return "dawn";
  if (theme === "premium") return "night";
  if (time !== "auto") return time;
  if (hour < 6 || hour >= 22) return "night";
  if (hour < 11) return "dawn";
  return hour < 17 ? "day" : "dusk";
}
