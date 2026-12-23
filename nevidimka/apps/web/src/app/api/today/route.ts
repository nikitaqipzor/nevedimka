import { NextRequest, NextResponse } from "next/server";
import {
  endFocusSession,
  getActiveMission,
  getOrCreateTodayPlan,
  getRecentPlans,
  getTaskById,
  getUserById,
  listTasksForPlan,
  listTaskIdsWithEvidenceForPlan,
  logAiCall,
  saveCheckIn,
  savePlannedTasks,
  saveTaskTextReport,
  setEveningReview,
  setReportedTaskProgress,
  startFocusSession,
  updateTaskStatus,
} from "@nevidimka/db";
import { AiRateLimitExceededError, coachAction, planDay, reviewEvidence } from "@nevidimka/ai";
import { formatEveningReview, nextStepFromEveningReview, validateTextLength } from "@nevidimka/shared-types";
import { requireSession } from "@/lib/session";
import { isAiConfigured } from "@/lib/aiAvailability";
import { dayNumberFor, todayInTimezone } from "@/lib/dates";

export async function GET(): Promise<NextResponse> {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;

  const [user, mission] = await Promise.all([
    getUserById(session.userId),
    getActiveMission(session.userId),
  ]);
  if (!user) return NextResponse.json({ code: "USER_NOT_FOUND" }, { status: 404 });
  if (!mission) return NextResponse.json({ state: "no_mission" });

  const today = todayInTimezone(user.timezone);
  const dayNumber = dayNumberFor(user.day0Date, today);
  const plan = await getOrCreateTodayPlan(session.userId, today, dayNumber);
  const [tasks, taskIdsWithEvidence, recentPlans] = await Promise.all([
    plan.mainTaskId ? listTasksForPlan(session.userId, plan.id) : [],
    plan.mainTaskId ? listTaskIdsWithEvidenceForPlan(session.userId, plan.id) : [],
    !plan.mainTaskId && plan.checkIn ? getRecentPlans(session.userId, 2) : [],
  ]);
  const previous = recentPlans.find((record) => record.id !== plan.id);

  return NextResponse.json({
    state: plan.mainTaskId ? "ready" : plan.checkIn ? "no_plan_yet" : "needs_checkin",
    aiConfigured: isAiConfigured(),
    dayNumber,
    programLength: user.programLength,
    missionTitle: mission.title,
    directions: mission.directions,
    userFirstName: user.firstName,
    plan: { id: plan.id, aiSummary: plan.aiSummary, checkIn: plan.checkIn, eveningReviewNote: plan.eveningReviewNote },
    nextStep: nextStepFromEveningReview(previous?.eveningReviewNote),
    tasks,
    taskIdsWithEvidence,
  });
}

type TodayAction =
  | { action: "checkin"; sleepQuality: number; energy: number; mood: number; stress: number }
  | { action: "manual_task"; title: string; direction?: string }
  | { action: "evening_review"; text: string }
  | { action: "postpone"; taskId: string }
  | { action: "focus_start"; taskId: string }
  | { action: "focus_stop"; sessionId: string }
  | { action: "report"; taskId: string; text: string }
  | { action: "report_progress"; taskId: string; percent: number }
  | { action: "coach"; taskId: string; note?: string };

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  const userId = session.userId;

  const body = (await req.json().catch(() => null)) as TodayAction | null;
  if (!body?.action) {
    return NextResponse.json({ code: "BAD_REQUEST", message: "missing action" }, { status: 400 });
  }

  switch (body.action) {
    case "checkin": {
      const [user, mission] = await Promise.all([getUserById(userId), getActiveMission(userId)]);
      if (!user || !mission) {
        return NextResponse.json({ code: "USER_NOT_FOUND" }, { status: 404 });
      }
      const today = todayInTimezone(user.timezone);
      const dayNumber = dayNumberFor(user.day0Date, today);
      const plan = await getOrCreateTodayPlan(userId, today, dayNumber);

      if (plan.mainTaskId) return NextResponse.json({ ok: true });
      const checkIn = {
        sleepQuality: body.sleepQuality,
        energy: body.energy,
        mood: body.mood,
        stress: body.stress,
      };
      if (Object.values(checkIn).some((value) => !Number.isInteger(value) || value < 1 || value > 5)) {
        return NextResponse.json({ code: "INVALID_CHECKIN", message: "Все оценки должны быть от 1 до 5." }, { status: 400 });
      }
      await saveCheckIn(userId, plan.id, checkIn);
      if (!isAiConfigured()) return NextResponse.json({ ok: true, requiresManualTask: true });

      const recentPlans = await getRecentPlans(userId, 2);
      const yesterdayPlan = recentPlans.find((p) => p.id !== plan.id);
      let yesterdayMainTaskTitle: string | undefined;
      let yesterdayCompletionPercent: number | null | undefined;
      if (yesterdayPlan) {
        const yesterdayTasks = await listTasksForPlan(userId, yesterdayPlan.id);
        const mainTask = yesterdayTasks.find((t) => t.isMainTask);
        yesterdayMainTaskTitle = mainTask?.title;
        yesterdayCompletionPercent = mainTask?.completionPercent ?? null;
      }

      let planResult: Awaited<ReturnType<typeof planDay>>;
      try {
        planResult = await planDay(
          {
            userFirstName: user.firstName ?? "друг",
            dayNumber,
            programLength: user.programLength,
            missionTitle: mission.title,
            directions: mission.directions,
            yesterdayMainTaskTitle,
            yesterdayCompletionPercent,
            previousEveningReview: yesterdayPlan?.eveningReviewNote,
            nextStep: nextStepFromEveningReview(yesterdayPlan?.eveningReviewNote),
            checkIn,
          },
          userId
        );
      } catch (err) {
        console.warn("AI day planner unavailable", (err as Error).name);
        return NextResponse.json({ ok: true, requiresManualTask: true });
      }
      const { output, tokensIn, tokensOut, costUsd } = planResult;
      await logAiCall({ userId, role: "day_planner", input: { dayNumber }, output, tokensIn, tokensOut, costUsd });

      if ("error" in output) {
        return NextResponse.json({ ok: true, requiresManualTask: true });
      }

      await savePlannedTasks({
        userId,
        dailyPlanId: plan.id,
        missionId: mission.id,
        mainTask: {
          title: output.main_task.title,
          estimateMinutes: output.main_task.estimate_minutes,
          direction: output.main_task.direction ?? undefined,
        },
        additionalTasks: output.additional_tasks.map((task) => ({
          title: task.title,
          estimateMinutes: task.estimate_minutes,
          direction: task.direction ?? undefined,
        })),
        summary: output.summary,
      });
      return NextResponse.json({ ok: true });
    }

    case "manual_task":
    case "evening_review": {
      const [user, mission] = await Promise.all([getUserById(userId), getActiveMission(userId)]);
      if (!user || !mission) return NextResponse.json({ code: "USER_NOT_FOUND" }, { status: 404 });
      const today = todayInTimezone(user.timezone);
      const plan = await getOrCreateTodayPlan(userId, today, dayNumberFor(user.day0Date, today));
      if (body.action === "manual_task") {
        const title = typeof body.title === "string" ? body.title.trim() : "";
        const error = validateTextLength("taskTitle", title);
        if (error) return NextResponse.json({ code: "INVALID_TASK", message: error }, { status: 400 });
        if (!plan.checkIn) return NextResponse.json({ code: "CHECKIN_REQUIRED", message: "Сначала заполни чек-ин." }, { status: 409 });
        const direction = body.direction;
        if (direction !== undefined && (typeof direction !== "string" || !mission.directions.includes(direction))) {
          return NextResponse.json({ code: "INVALID_DIRECTION", message: "Выбери направление из текущей миссии." }, { status: 400 });
        }
        const { task } = await savePlannedTasks({
          userId, dailyPlanId: plan.id, missionId: mission.id, mainTask: { title, direction },
        });
        return NextResponse.json({ ok: true, task });
      }
      const text = typeof body.text === "string" ? body.text.trim() : "";
      const error = validateTextLength("eveningReviewNote", text);
      if (error) return NextResponse.json({ code: "INVALID_EVENING_REVIEW", message: error }, { status: 400 });
      if (!plan.mainTaskId) return NextResponse.json({ code: "PLAN_REQUIRED", message: "Сначала сохрани главную задачу." }, { status: 409 });
      await setEveningReview(userId, plan.id, formatEveningReview(text));
      return NextResponse.json({ ok: true });
    }

    case "postpone": {
      const task = await updateTaskStatus(userId, body.taskId, "postponed");
      return NextResponse.json({ ok: true, task });
    }

    case "focus_start": {
      const focusSession = await startFocusSession(userId, body.taskId);
      await updateTaskStatus(userId, body.taskId, "in_progress");
      return NextResponse.json({ ok: true, session: focusSession });
    }

    case "focus_stop": {
      const focusSession = await endFocusSession(userId, body.sessionId, false);
      return NextResponse.json({ ok: true, session: focusSession });
    }

    case "report": {
      const text = typeof body.text === "string" ? body.text : "";
      const lengthError = validateTextLength("reportText", text);
      if (lengthError) {
        return NextResponse.json({ code: "TEXT_TOO_LONG", message: lengthError }, { status: 400 });
      }
      const task = await getTaskById(userId, body.taskId);
      if (!task) return NextResponse.json({ code: "TASK_NOT_FOUND" }, { status: 404 });
      await saveTaskTextReport(userId, task.id, text);
      if (task.status === "done") return NextResponse.json({ ok: true, task, comment: "Отчёт сохранён." });
      if (!isAiConfigured()) {
        return NextResponse.json({ ok: true, requiresManualProgress: true, comment: "Отчёт сохранён. Оцени результат вручную." });
      }

      let reviewResult: Awaited<ReturnType<typeof reviewEvidence>>;
      try {
        reviewResult = await reviewEvidence(
          {
            taskTitle: task.title,
            taskEstimateMinutes: task.estimateMinutes,
            reportText: text,
          },
          userId
        );
      } catch (err) {
        console.warn("AI evidence reviewer unavailable", (err as Error).name);
        return NextResponse.json({ ok: true, requiresManualProgress: true, comment: "Отчёт сохранён. Можно указать выполненный процент вручную." });
      }
      const { output, tokensIn, tokensOut, costUsd } = reviewResult;
      await logAiCall({
        userId,
        role: "result_reviewer",
        input: { taskId: body.taskId, reportText: text },
        output,
        tokensIn,
        tokensOut,
        costUsd,
      });

      if (output.needs_clarification || output.completion_percent === null) {
        return NextResponse.json({ ok: true, needsClarification: true, comment: output.comment });
      }
      const percent = output.completion_percent;
      const updated = await setReportedTaskProgress(userId, body.taskId, percent);
      return NextResponse.json({ ok: true, task: updated, comment: output.comment });
    }

    case "report_progress": {
      if (!Number.isInteger(body.percent) || body.percent < 0 || body.percent > 100) {
        return NextResponse.json({ code: "INVALID_PROGRESS", message: "Укажи целый процент от 0 до 100." }, { status: 400 });
      }
      const task = await setReportedTaskProgress(userId, body.taskId, body.percent);
      if (!task) return NextResponse.json({ code: "REPORT_REQUIRED", message: "Открой незавершённую задачу с сохранённым отчётом." }, { status: 409 });
      return NextResponse.json({ ok: true, task });
    }

    case "coach": {
      if (body.note) {
        const lengthError = validateTextLength("actionCoachNote", body.note);
        if (lengthError) {
          return NextResponse.json({ code: "TEXT_TOO_LONG", message: lengthError }, { status: 400 });
        }
      }
      const task = await getTaskById(userId, body.taskId);
      if (!task) return NextResponse.json({ code: "TASK_NOT_FOUND" }, { status: 404 });

      let coachResult: Awaited<ReturnType<typeof coachAction>>;
      try {
        coachResult = await coachAction(
          {
            taskTitle: task.title,
            userNote: body.note,
          },
          userId
        );
      } catch (err) {
        if (err instanceof AiRateLimitExceededError) {
          return NextResponse.json(
            { code: "AI_RATE_LIMIT_EXCEEDED", message: err.message },
            { status: 429 }
          );
        }
        throw err;
      }
      const { output, tokensIn, tokensOut, costUsd } = coachResult;
      await logAiCall({
        userId,
        role: "action_coach",
        input: { taskId: body.taskId, note: body.note },
        output,
        tokensIn,
        tokensOut,
        costUsd,
      });
      return NextResponse.json({ ok: true, output });
    }

    default:
      return NextResponse.json({ code: "BAD_REQUEST", message: "unknown action" }, { status: 400 });
  }
}
