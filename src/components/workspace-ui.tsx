"use client";
/** Actions available from anywhere in the workspace: task drawer, quick add, journal entry, status changes. */
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { addDays, completionInstant, lateEntryDay, localDateOf, relativeDate } from "@/lib/dates";
import { useDbUpdateNeeded, useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { Priority, Task, TaskStatus, TaskType, Visibility } from "@/lib/types";
import { useSession } from "./session";
import { useAsk } from "./ui/overlay";

export interface QuickAddDefaults {
  title?: string;
  projectId?: string | null;
  type?: TaskType;
  priority?: Priority;
  status?: TaskStatus;
  scheduleDate?: string | null;
  visibility?: Visibility;
  /** Opens in "Already done" mode for this day. */
  completedOn?: string;
}

export interface ActivityDefaults {
  taskId?: string;
  projectId?: string | null;
  title?: string;
}

interface WorkspaceUI {
  openTask: (id: string) => void;
  closeTask: () => void;
  quickAdd: QuickAddDefaults | null;
  openQuickAdd: (defaults?: QuickAddDefaults) => void;
  closeQuickAdd: () => void;
  activity: ActivityDefaults | null;
  openActivity: (defaults?: ActivityDefaults) => void;
  closeActivity: () => void;
  /** `completedOn` records the work against an earlier day. */
  changeStatus: (task: Task, status: TaskStatus, completedOn?: string) => Promise<void>;
  /** Moves finished tasks to the day they were really done; asks for the date when none is given. */
  setCompletionDate: (tasks: Pick<Task, "id" | "ref">[], date?: string) => Promise<boolean>;
  reschedule: (taskIds: string[], date: string | null) => Promise<void>;
  setArchived: (task: Task, archived: boolean) => Promise<void>;
}

const Context = createContext<WorkspaceUI | null>(null);

export function useUI() {
  const ui = useContext(Context);
  if (!ui) throw new Error("useUI outside the workspace");
  return ui;
}

export function WorkspaceUIProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const ask = useAsk();
  const write = useWrite();
  const { today, tz } = useSession();
  const updateNeeded = useDbUpdateNeeded();
  const [quickAdd, setQuickAdd] = useState<QuickAddDefaults | null>(null);
  const [activity, setActivity] = useState<ActivityDefaults | null>(null);

  // The drawer lives in the URL so filters, scroll position and the Back button keep working.
  const openTask = useCallback(
    (id: string) => {
      const params = new URLSearchParams(window.location.search);
      params.set("task", id);
      router.push(`${pathname}?${params}`, { scroll: false });
    },
    [pathname, router],
  );
  const closeTask = useCallback(() => {
    const params = new URLSearchParams(window.location.search);
    params.delete("task");
    router.replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false });
  }, [pathname, router]);

  const setCompletionDate = useCallback(
    async (tasks: Pick<Task, "id" | "ref">[], date?: string) => {
      if (!tasks.length) return false;
      let day = date;
      if (!day) {
        const answer = await ask({
          title: "When was this finished?",
          description: tasks.length === 1 ? tasks[0].ref : `${tasks.length} tasks`,
          confirmLabel: "Save date",
          fields: [{ name: "date", label: "Completed on", type: "date", required: true, defaultValue: addDays(today, -1) }],
        });
        if (!answer) return false;
        day = answer.date;
      }
      if (day > today) {
        toast.error("The completion date cannot be in the future.");
        return false;
      }
      const result = await write<{ completed_at: string | null }[]>(
        supabase()
          .from("tasks")
          .update({ completed_at: completionInstant(day, tz) })
          .in("id", tasks.map((t) => t.id))
          .select("completed_at"),
      );
      if (!result.ok) return false;
      // An older database replaces the date with "now" without complaining.
      if (result.data.some((row) => row.completed_at && localDateOf(row.completed_at, tz) !== day)) {
        toast.error("The date was not saved. Run the database update (supabase/migrations/0006) first.");
        return false;
      }
      toast.success(`Filed under ${relativeDate(day, today)}`);
      return true;
    },
    [ask, write, today, tz],
  );

  const changeStatus = useCallback(
    async (task: Task, status: TaskStatus, completedOn?: string) => {
      if (status === task.status) return;
      if (status === "completed" && completedOn && completedOn < today && updateNeeded) {
        toast.error("Run the database update first, so finished work is filed on the right day.");
        return;
      }
      const patch: Partial<Task> = { status };
      // A task typed in after its day was finished then, not at the moment it is ticked.
      const doneDay = completedOn ?? (updateNeeded ? null : lateEntryDay(task, tz));
      if (status === "completed" && doneDay && doneDay < today) patch.completed_at = completionInstant(doneDay, tz);
      if (status === "blocked") {
        const answer = await ask({
          title: "What is blocking this?",
          description: `${task.ref} · ${task.title}`,
          confirmLabel: "Mark blocked",
          fields: [
            { name: "reason", label: "What is needed", type: "textarea", required: true, placeholder: "e.g. Waiting for production payment access" },
            { name: "by", label: "Waiting on (person or organisation)" },
            { name: "followup", label: "Follow up on", type: "date" },
          ],
        });
        if (!answer) return;
        patch.blocked_reason = answer.reason;
        patch.blocked_by = answer.by || null;
        patch.followup_date = answer.followup || null;
      } else if (status === "cancelled") {
        const answer = await ask({
          title: "Cancel this task?",
          description: `${task.ref} · ${task.title}`,
          confirmLabel: "Cancel task",
          danger: true,
          fields: [{ name: "reason", label: "Why", type: "textarea", required: true }],
        });
        if (!answer) return;
        patch.cancel_reason = answer.reason;
      } else if (task.status === "blocked") {
        const answer = await ask({
          title: "Blocker cleared?",
          description: task.blocked_reason ?? undefined,
          confirmLabel: "Unblock",
          fields: [{ name: "note", label: "Resolution note (optional)", type: "textarea" }],
        });
        if (!answer) return;
        patch.resolution_note = answer.note || null;
      }
      const result = await write(supabase().from("tasks").update(patch).eq("id", task.id), status === "completed" ? undefined : "Status updated");
      if (result.ok && status === "completed") {
        const day = patch.completed_at ? doneDay! : today;
        toast.success(`${task.ref} done · ${relativeDate(day, today)}`, {
          action: { label: "Change date", onClick: () => setCompletionDate([task]) },
        });
      }
    },
    [ask, write, today, tz, setCompletionDate, updateNeeded],
  );

  const reschedule = useCallback(
    async (taskIds: string[], date: string | null) => {
      if (!taskIds.length) return;
      const label = taskIds.length === 1 ? "Task" : `${taskIds.length} tasks`;
      await write(
        supabase().from("tasks").update({ schedule_date: date }).in("id", taskIds),
        date ? `${label} scheduled` : `${label} unscheduled`,
      );
    },
    [write],
  );

  const setArchived = useCallback(
    async (task: Task, archived: boolean) => {
      await write(
        supabase().from("tasks").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", task.id),
        archived ? `${task.ref} archived. Find it under Tasks › Archived.` : `${task.ref} restored`,
      );
    },
    [write],
  );

  const value = useMemo<WorkspaceUI>(
    () => ({
      openTask,
      closeTask,
      quickAdd,
      openQuickAdd: (d = {}) => setQuickAdd(d),
      closeQuickAdd: () => setQuickAdd(null),
      activity,
      openActivity: (d = {}) => setActivity(d),
      closeActivity: () => setActivity(null),
      changeStatus,
      setCompletionDate,
      reschedule,
      setArchived,
    }),
    [openTask, closeTask, quickAdd, activity, changeStatus, setCompletionDate, reschedule, setArchived],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
