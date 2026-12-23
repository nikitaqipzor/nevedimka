import {
  getActiveMission,
  getOrCreateTodayPlan,
  getRecentPlans,
  getUserById,
  listTasksForPlan,
  logAiCall,
  saveCheckIn,
  savePlannedTasks,
} from "@nevidimka/db";
import { planDay } from "@nevidimka/ai";
import { createLogger } from "@nevidimka/logger";
import { nextStepFromEveningReview, validateTextLength } from "@nevidimka/shared-types";
import type { DailyCheckIn, DailyPlan, Mission, User } from "@nevidimka/shared-types";
import { InlineKeyboard } from "grammy";
import { todayTaskKeyboard } from "../keyboards.js";
import { dayNumberFor, todayInTimezone } from "../utils/dates.js";
import type { BotContext } from "../types.js";

const log = createLogger("bot:today");

export interface OutboundMessage {
  text: string;
  keyboard?: InlineKeyboard;
  awaitingManualTask?: boolean;
}

/**
 * ctx-bound handler for the /today command. Pure message construction lives
 * in the exported *Message() builders below so jobs/morning.ts can send the
 * exact same content proactively via bot.api.sendMessage, without needing a
 * live ctx (there is no incoming update to attach one to on a cron tick).
 */
export async function handleToday(ctx: BotContext): Promise<void> {
  const userId = ctx.session.userId!;
  const [user, mission] = await Promise.all([getUserById(userId), getActiveMission(userId)]);

  if (!user) {
    await ctx.reply("Не нашёл профиль, начни с /start.");
    return;
  }
  if (!mission) {
    await ctx.reply("Сначала нужно запустить систему: /start.");
    return;
  }

  const today = todayInTimezone(user.timezone);
  const dayNumber = dayNumberFor(user.day0Date, today);
  const plan = await getOrCreateTodayPlan(userId, today, dayNumber);

  if (plan.mainTaskId) {
    const msg = await buildExistingPlanMessage(userId, plan);
    await ctx.reply(msg.text, { reply_markup: msg.keyboard });
    return;
  }

  if (plan.checkIn) {
    const msg = await buildGeneratedPlanMessage(userId, user, mission, plan);
    if (msg.awaitingManualTask) ctx.session.awaiting = { kind: "manual_task", planId: plan.id };
    await ctx.reply(msg.text, { reply_markup: msg.keyboard });
    return;
  }

  ctx.session.awaiting = { kind: "checkin", planId: plan.id };
  await ctx.reply(buildCheckInPrompt(user, dayNumber));
}

export function buildCheckInPrompt(user: User, dayNumber: number): string {
  return (
    `${user.firstName ?? "Привет"}, день ${dayNumber} из ${user.programLength}.\n\n` +
    "Оцени по шкале 1-5 через пробел: сон, энергия, настроение, стресс.\n" +
    "Например: 4 3 3 2"
  );
}

export async function buildExistingPlanMessage(
  userId: string,
  plan: DailyPlan
): Promise<OutboundMessage> {
  const tasks = await listTasksForPlan(userId, plan.id);
  const mainTask = tasks.find((t) => t.isMainTask);
  const additional = tasks.filter((t) => !t.isMainTask);

  const lines = [plan.aiSummary ?? "План на сегодня:"];
  if (mainTask) {
    lines.push(`\nГлавная задача: ${mainTask.title} (${mainTask.status})`);
  }
  if (additional.length) {
    lines.push("\nДополнительно:");
    for (const t of additional) lines.push(`  • ${t.title} (${t.status})`);
  }

  return {
    text: lines.join("\n"),
    keyboard: mainTask ? todayTaskKeyboard(mainTask.id) : undefined,
  };
}

export function parseCheckIn(text: string): DailyCheckIn | null {
  const parts = text.trim().split(/\s+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 1 || n > 5)) {
    return null;
  }
  const [sleepQuality, energy, mood, stress] = parts;
  return { sleepQuality, energy, mood, stress };
}

export async function handleCheckInText(ctx: BotContext, text: string): Promise<void> {
  const awaiting = ctx.session.awaiting;
  if (!awaiting || awaiting.kind !== "checkin") return;

  const userId = ctx.session.userId!;
  const [user, mission] = await Promise.all([getUserById(userId), getActiveMission(userId)]);
  if (!user || !mission) {
    await ctx.reply("Что-то пошло не так с профилем. Попробуй /today ещё раз.");
    return;
  }
  const today = todayInTimezone(user.timezone);
  const plan = await getOrCreateTodayPlan(userId, today, dayNumberFor(user.day0Date, today));
  if (awaiting.planId !== plan.id) {
    ctx.session.awaiting = undefined;
    await ctx.reply("Этот чек-ин уже устарел. Открой /today для нового дня.");
    return;
  }
  if (plan.mainTaskId) {
    ctx.session.awaiting = undefined;
    const msg = await buildExistingPlanMessage(userId, plan);
    await ctx.reply(msg.text, { reply_markup: msg.keyboard });
    return;
  }

  // grammy's session() plugin only persists ctx.session mutations if the
  // whole update handler resolves without throwing. saveCheckIn below is a
  // durable write that happens before the AI call inside
  // buildGeneratedPlanMessage (planDay) — if that call throws (rate limit,
  // parse error), the "awaiting = undefined" mutation from a previous
  // invocation gets silently discarded and reverts to "checkin", even though
  // the check-in was already saved. Re-derive from the DB (the source of
  // truth) instead of trusting a possibly-stale session: if this plan
  // already has a check-in, skip straight to showing the plan rather than
  // re-parsing/re-saving/re-running the AI call.
  if (plan.checkIn) {
    ctx.session.awaiting = undefined;
    const msg = await buildGeneratedPlanMessage(userId, user, mission, plan);
    if (msg.awaitingManualTask) ctx.session.awaiting = { kind: "manual_task", planId: plan.id };
    await ctx.reply(msg.text, { reply_markup: msg.keyboard });
    return;
  }

  const checkIn = parseCheckIn(text);
  if (!checkIn) {
    await ctx.reply("Не понял формат. Пришли четыре числа 1-5 через пробел, например: 4 3 3 2");
    return;
  }

  await saveCheckIn(userId, plan.id, checkIn);
  ctx.session.awaiting = undefined;

  const msg = await buildGeneratedPlanMessage(userId, user, mission, { ...plan, checkIn });
  if (msg.awaitingManualTask) ctx.session.awaiting = { kind: "manual_task", planId: plan.id };
  await ctx.reply(msg.text, { reply_markup: msg.keyboard });
}

export async function buildGeneratedPlanMessage(
  userId: string,
  user: User,
  mission: Mission,
  plan: DailyPlan
): Promise<OutboundMessage> {
  const recentPlans = await getRecentPlans(userId, 2);
  const yesterdayPlan = recentPlans.find((p) => p.id !== plan.id);
  const nextStep = nextStepFromEveningReview(yesterdayPlan?.eveningReviewNote);

  let yesterdayMainTaskTitle: string | undefined;
  let yesterdayCompletionPercent: number | null | undefined;
  if (yesterdayPlan) {
    const yesterdayTasks = await listTasksForPlan(userId, yesterdayPlan.id);
    const mainTask = yesterdayTasks.find((t) => t.isMainTask);
    yesterdayMainTaskTitle = mainTask?.title;
    yesterdayCompletionPercent = mainTask?.completionPercent ?? null;
  }

  let proposed: Awaited<ReturnType<typeof planDay>>;
  try {
    proposed = await planDay(
      {
        userFirstName: user.firstName ?? "друг",
        dayNumber: plan.dayNumber,
        programLength: user.programLength,
        missionTitle: mission.title,
        directions: mission.directions,
        yesterdayMainTaskTitle,
        yesterdayCompletionPercent,
        previousEveningReview: yesterdayPlan?.eveningReviewNote,
        nextStep,
        checkIn: plan.checkIn ?? {},
      },
      userId
    );
  } catch (err) {
    log.warn({ errorType: (err as Error).name, userId }, "AI day planner unavailable");
    return buildManualTaskPrompt(plan.id, nextStep);
  }
  const { output, tokensIn, tokensOut, costUsd } = proposed;
  await logAiCall({
    userId,
    role: "day_planner",
    input: { dayNumber: plan.dayNumber },
    output,
    tokensIn,
    tokensOut,
    costUsd,
  });

  if ("error" in output) {
    return buildManualTaskPrompt(plan.id, nextStep);
  }

  const { task, created } = await savePlannedTasks({
    userId,
    dailyPlanId: plan.id,
    missionId: mission.id,
    mainTask: {
      title: output.main_task.title,
      estimateMinutes: output.main_task.estimate_minutes,
      direction: output.main_task.direction ?? undefined,
    },
    additionalTasks: output.additional_tasks.map((t) => ({
      title: t.title,
      estimateMinutes: t.estimate_minutes,
      direction: t.direction ?? undefined,
    })),
    summary: output.summary,
  });
  if (!created) return buildExistingPlanMessage(userId, plan);

  return {
    text: `${output.summary}\n\n${output.reasoning_note}`,
    keyboard: todayTaskKeyboard(task.id),
  };
}

function buildManualTaskPrompt(planId: string, nextStep?: string): OutboundMessage {
  const keyboard = new InlineKeyboard().text("Ввести задачу", `today:manual:type:${planId}`);
  if (nextStep) keyboard.row().text("Взять вечерний шаг", `today:manual:use:${planId}`);
  return {
    text: "AI-планировщик сейчас недоступен. Напиши главную задачу вручную." +
      (nextStep ? `\n\nШаг из вечернего итога: ${nextStep}` : ""),
    keyboard,
    awaitingManualTask: true,
  };
}

async function getManualTaskContext(ctx: BotContext, planId: string) {
  const userId = ctx.session.userId!;
  const [user, mission] = await Promise.all([getUserById(userId), getActiveMission(userId)]);
  if (!user || !mission) return null;
  const date = todayInTimezone(user.timezone);
  const plan = await getOrCreateTodayPlan(userId, date, dayNumberFor(user.day0Date, date));
  if (plan.id !== planId || !plan.checkIn) return null;
  return { userId, mission, plan };
}

export async function handleManualTaskRequest(ctx: BotContext, planId: string, useNextStep: boolean): Promise<void> {
  const current = await getManualTaskContext(ctx, planId);
  if (!current) {
    await ctx.reply("Открой актуальный план командой /today.");
    return;
  }
  ctx.session.awaiting = { kind: "manual_task", planId };
  if (useNextStep) {
    const previous = (await getRecentPlans(current.userId, 2)).find((plan) => plan.id !== planId);
    const nextStep = nextStepFromEveningReview(previous?.eveningReviewNote);
    if (nextStep) {
      await handleManualTaskText(ctx, nextStep);
      return;
    }
  }
  await ctx.reply("Напиши главную задачу на сегодня.");
}

export async function handleManualTaskText(ctx: BotContext, text: string): Promise<void> {
  const awaiting = ctx.session.awaiting;
  if (awaiting?.kind !== "manual_task") return;
  const title = text.trim();
  const error = validateTextLength("taskTitle", title);
  if (error) {
    await ctx.reply(error);
    return;
  }
  const current = await getManualTaskContext(ctx, awaiting.planId);
  ctx.session.awaiting = undefined;
  if (!current) {
    await ctx.reply("Открой актуальный план командой /today.");
    return;
  }
  const { task } = await savePlannedTasks({
    userId: current.userId,
    dailyPlanId: current.plan.id,
    missionId: current.mission.id,
    mainTask: { title },
  });
  await ctx.reply(`Главная задача: ${task.title}`, { reply_markup: todayTaskKeyboard(task.id) });
}
