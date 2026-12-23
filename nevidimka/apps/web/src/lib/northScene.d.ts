import type { Phase, Weather } from "./appearance";

export function createNorthScene(canvas: HTMLCanvasElement, scene: number):
  ((seconds: number, phase: Phase, weather: Weather | "default") => void) | null;
