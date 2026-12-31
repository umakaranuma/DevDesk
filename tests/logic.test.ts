import { describe, expect, it } from "vitest";
import { addDays, calendarDay, completionInstant, doneOnWrongDay, lateEntryDay, eventTime, formatDate, formatLongDate, isOverdue, monthRange, nextWorkingDay, todayIn, utcRange, weekRange } from "../src/lib/dates";
import { checkFile, matchesSignature } from "../src/lib/files";
import { dayInfo, HOLIDAYS, MERCANTILE } from "../src/lib/holidays";
import { buildReport, renderReport, statusAt, type ReportInput, parseReport, plainReport } from "../src/lib/reports";
import type { Activity, Task } from "../src/lib/types";

const TZ = "Asia/Colombo";

describe("dates", () => {
  it("uses the workspace date, not the UTC date", () => {
    expect(todayIn(TZ, new Date("2026-12-30T20:00:00Z"))).toBe("2026-12-31");
  });
  it("bounds a local day in UTC", () => {
    expect(utcRange("2026-12-30", "2026-12-30", TZ)).toEqual({
      from: "2026-12-29T18:30:00.000Z",
      to: "2026-12-30T18:30:00.000Z",
    });
  });
  it("formats dates the same on every machine", () => {
    expect(formatDate("2026-12-30", { weekday: "short", day: "numeric", month: "short" })).toBe("Wed 30 Dec");
    expect(formatDate("2026-09-05")).toBe("5 Sep");
    expect(formatDate("2026-12-01", { month: "long", year: "numeric" })).toBe("December 2026");
    expect(formatLongDate("2026-12-30")).toBe("Wednesday 30 December");
  });
  it("skips non-working days", () => {
    // 1 January 2027 is a Friday.
    expect(nextWorkingDay("2027-01-01", [1, 2, 3, 4, 5])).toBe("2027-01-04");
    expect(nextWorkingDay("2027-01-01", [0, 1, 2, 3, 4, 5, 6])).toBe("2027-01-02");
  });
  it("respects the configured week start and month length", () => {
    expect(weekRange("2026-12-30", 1)).toEqual({ start: "2026-12-28", end: "2027-01-03" });
    expect(weekRange("2026-12-30", 0)).toEqual({ start: "2026-12-27", end: "2027-01-02" });
    expect(monthRange("2028-02-10")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("marks overdue only for open work", () => {
    expect(isOverdue("2026-12-29", "planned", "2026-12-30")).toBe(true);
    expect(isOverdue("2026-12-29", "completed", "2026-12-30")).toBe(false);
    expect(isOverdue("2026-12-30", "planned", "2026-12-30")).toBe(false);
  });
});

const task = (id: string, extra: Partial<Task> = {}): Task =>
  ({
    id, ref: `DEV-${id}`, title: `Task ${id}`, type: "feature", status: "planned", owner_user_id: "me",
    assignee_id: null, project_id: null, created_at: "2026-12-01T00:00:00.000Z", archived_at: null,
    estimate_min: 60, blocked_reason: null, ...extra,
  }) as Task;

const event = (taskId: string, type: string, at: string, after?: string, before?: string): Activity =>
  ({
    id: `${taskId}-${type}-${at}`, actor_id: "me", task_id: taskId, project_id: null, event_type: type,
    occurred_at: at, after_data: after ? { status: after } : null, before_data: before ? { status: before } : null,
    title: `${type} ${taskId}`, source: "system", archived_at: null,
  }) as Activity;

const report = (tasks: Task[], events: Activity[], extra: Partial<ReportInput> = {}) =>
  buildReport({
    type: "daily", start: "2026-12-30", end: "2026-12-30", tz: TZ, userId: "me", projectId: null,
    tasks, events, timeEntries: [], plan: null, ...extra,
  });

describe("leave days", () => {
  const weekdays = [1, 2, 3, 4, 5];

  it("treats Sundays, Poya days and mercantile holidays as rest days", () => {
    expect(dayInfo("2027-01-03", weekdays)).toEqual({ kind: "weekend", label: "Sunday", leave: true });
    expect(dayInfo("2027-01-15", weekdays)).toEqual({ kind: "mercantile", label: "Tamil Thai Pongal", leave: true });
    expect(dayInfo("2027-01-22", weekdays)).toEqual({ kind: "poya", label: "Duruthu Poya", leave: true });
    expect(dayInfo("2027-01-04", weekdays)).toBeNull();
    expect(dayInfo("2027-01-02", [1, 2, 3, 4, 5, 6])).toBeNull();
  });

  it("names other public holidays but keeps them as working days", () => {
    expect(dayInfo("2027-03-26", weekdays)).toEqual({ kind: "public", label: "Good Friday", leave: false });
    expect(nextWorkingDay("2027-03-25", weekdays)).toBe("2027-03-26");
  });

  it("lists eight mercantile holidays a year, all of them named", () => {
    for (const year of ["2026", "2027"]) {
      const days = [...MERCANTILE].filter((d) => d.startsWith(year));
      expect(days).toHaveLength(8);
      expect(days.every((d) => HOLIDAYS[d])).toBe(true);
    }
  });

  it("skips holidays when suggesting the next working day", () => {
    // 13 and 14 April are the New Year holidays.
    expect(nextWorkingDay("2027-04-12", weekdays)).toBe("2027-04-15");
  });

  it("holds 25 dates for each loaded year", () => {
    for (const year of ["2026", "2027"]) {
      expect(Object.keys(HOLIDAYS).filter((d) => d.startsWith(year) && addDays(d, 0) === d)).toHaveLength(25);
    }
  });
});

describe("tasks added for an earlier date", () => {
  const tz = "Asia/Colombo";
  const late = { status: "completed", schedule_date: "2026-12-28", created_at: "2026-12-30T04:00:00.000Z", completed_at: "2026-12-30T05:00:00.000Z" };

  it("files a task under the date chosen for it, whenever it was ticked", () => {
    expect(calendarDay(late, tz)).toBe("2026-12-28");
    expect(calendarDay({ schedule_date: null, completed_at: late.completed_at }, tz)).toBe("2026-12-30");
  });

  it("spots done dates that were stamped when the task was typed in", () => {
    expect(doneOnWrongDay(late, tz)).toBe(true);
    // Already corrected to its own day.
    expect(doneOnWrongDay({ ...late, completed_at: "2026-12-28T11:30:00.000Z" }, tz)).toBe(false);
    // Planned in advance and finished late is genuine, not a mistake.
    expect(doneOnWrongDay({ ...late, created_at: "2026-12-27T04:00:00.000Z" }, tz)).toBe(false);
    expect(lateEntryDay(late, tz)).toBe("2026-12-28");
  });
});

describe("work recorded after the day it was done", () => {
  const now = new Date("2026-12-30T06:00:00.000Z");

  it("files today as now and an earlier day at the end of that day", () => {
    expect(completionInstant("2026-12-30", TZ, now)).toBe(now.toISOString());
    expect(completionInstant("2026-12-28", TZ, now)).toBe("2026-12-28T11:30:00.000Z"); // 17:00 local
  });

  it("does not invent a clock time for it", () => {
    expect(eventTime({ occurred_at: "2026-12-28T11:30:00.000Z", after_data: { backdated: true } }, TZ)).toBe("—");
    expect(eventTime({ occurred_at: "2026-12-28T11:30:00.000Z", after_data: null }, TZ)).toBe("17:00");
  });

  it("appears in that day's report and not in today's", () => {
    const old = task("1", { status: "completed", completed_at: "2026-12-28T11:30:00.000Z", created_at: "2026-12-30T04:00:00.000Z" });
    const events = [event("1", "task.completed", "2026-12-28T11:30:00.000Z", "completed")];
    expect(report([old], events, { start: "2026-12-28", end: "2026-12-28" }).completed.map((c) => c.id)).toEqual(["1"]);
    expect(report([old], events).completed).toEqual([]);
  });
});

describe("reports", () => {
  it("counts each completed task once", () => {
    const snapshot = report(
      [task("1", { status: "completed" })],
      [
        event("1", "task.completed", "2026-12-30T04:00:00.000Z", "completed"),
        event("1", "task.reopened", "2026-12-30T05:00:00.000Z", "in_progress"),
        event("1", "task.completed", "2026-12-30T06:00:00.000Z", "completed"),
      ],
    );
    expect(snapshot.completed.map((c) => c.id)).toEqual(["1"]);
    expect(snapshot.reopened.map((c) => c.id)).toEqual(["1"]);
    expect(snapshot.estimatedMinutes).toBe(60);
  });

  it("does not report a reopened task as delivered", () => {
    const snapshot = report(
      [task("1", { status: "in_progress" })],
      [
        event("1", "task.completed", "2026-12-30T04:00:00.000Z", "completed"),
        event("1", "task.reopened", "2026-12-30T05:00:00.000Z", "in_progress"),
      ],
    );
    expect(snapshot.completed).toEqual([]);
    expect(snapshot.inProgress.map((c) => c.id)).toEqual(["1"]);
  });

  it("uses local day boundaries", () => {
    const snapshot = report(
      [task("1", { status: "completed" }), task("2", { status: "completed" })],
      [
        event("1", "task.completed", "2026-12-29T19:00:00.000Z", "completed"), // 00:30 local on the 30th
        event("2", "task.completed", "2026-12-30T19:00:00.000Z", "completed"), // 00:30 local on the 31st
      ],
    );
    expect(snapshot.completed.map((c) => c.id)).toEqual(["1"]);
  });

  it("shows status as it was at the cutoff, not as it is now", () => {
    const current = task("1", { status: "completed" });
    const events = [
      event("1", "task.created", "2026-12-20T04:00:00.000Z", "planned"),
      event("1", "task.blocked", "2026-12-30T04:00:00.000Z", "blocked", "planned"),
      event("1", "task.completed", "2027-01-02T04:00:00.000Z", "completed", "blocked"),
    ];
    expect(statusAt(current, events, "2026-12-30T18:30:00.000Z")).toBe("blocked");
    expect(report([current], events).blocked.map((b) => b.id)).toEqual(["1"]);
  });

  it("never invents time or deployments", () => {
    const snapshot = report([task("1")], []);
    expect(snapshot.trackedMinutes).toBe(0);
    expect(renderReport(snapshot)).toContain("No deployments recorded.");
    expect(renderReport(snapshot)).not.toContain("## Time");
  });

  it("omits references from the management version", () => {
    const snapshot = report(
      [task("7", { status: "completed" })],
      [event("7", "task.completed", "2026-12-30T04:00:00.000Z", "completed")],
    );
    expect(renderReport(snapshot)).toContain("DEV-7 Task 7");
    expect(renderReport(snapshot, { management: true })).not.toContain("DEV-7");
  });
});

describe("upload policy", () => {
  it("rejects executables, secrets, oversize and mismatched files", () => {
    expect(checkFile("run.exe", 10, "application/octet-stream").ok).toBe(false);
    expect(checkFile(".env.production", 10, "text/plain").ok).toBe(false);
    expect(checkFile("release.jks", 10, "").ok).toBe(false);
    expect(checkFile("a.pdf", 26 * 1024 * 1024, "application/pdf").ok).toBe(false);
    expect(checkFile("a.pdf", 10, "image/png").ok).toBe(false);
    expect(checkFile("../a.pdf", 10, "application/pdf").ok).toBe(false);
    expect(checkFile("notes.md", 10, "").ok).toBe(true);
  });
  it("checks file signatures", () => {
    expect(matchesSignature("application/pdf", new TextEncoder().encode("%PDF-1.7"))).toBe(true);
    expect(matchesSignature("image/png", new TextEncoder().encode("MZ binary"))).toBe(false);
    expect(matchesSignature("text/plain", new Uint8Array([0x4d, 0x5a, 0x90]))).toBe(false);
  });
});

describe("report as a document", () => {
  const text = "## Completed today\n- DEV-007 Fix the gateway\n- Helped support\n\n## Blockers and dependencies\nNone recorded.";

  it("splits sections, bullets and references", () => {
    const [done, blockers] = parseReport(text);
    expect(done.heading).toBe("Completed today");
    expect(done.items).toEqual([{ ref: "DEV-007", text: "Fix the gateway" }, { ref: null, text: "Helped support" }]);
    expect(blockers.items).toBeNull();
    expect(blockers.text).toBe("None recorded.");
  });

  it("copies without the markup", () => {
    expect(plainReport(text)).toBe("Completed today\n• DEV-007 Fix the gateway\n• Helped support\n\nBlockers and dependencies\nNone recorded.");
  });
});
