import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { StoryProgram, StoryScene } from "@nevidimka/db";
import { renderStory } from "./story-render.js";
import { directDocumentary, storyTools } from "./story-director.js";
import { illustrate } from "./story-stills.js";

export async function prepareDocumentary(program: StoryProgram) {
  const cwd = await mkdtemp(join(tmpdir(), "story-director-"));
  try {
    const tools = await storyTools();
    const plan = await directDocumentary(program, cwd, tools);
    const frames = await illustrate(plan, cwd, tools);
    return { ...plan, frames, tools };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

export async function produceStory(input: StoryScene[], load: Parameters<typeof renderStory>[1]) {
  const program = input[0]?.program;
  const plan = program ? await prepareDocumentary(program) : undefined;
  const scenes = plan?.scenes ?? input;
  const result = await renderStory(scenes, load, undefined, plan);
  return {
    ...result,
    scenes,
    ai: plan?.ai ?? false,
    warnings: [...(plan?.warnings ?? []), ...result.warnings],
  };
}
