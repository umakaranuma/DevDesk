"use client";
/** Actions available from anywhere in the workspace: task drawer, quick add, journal entry, status changes. */
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { Priority, Task, TaskStatus, TaskType, Visibility } from "@/lib/types";
import { useAsk } from "./ui/overlay";

export interface QuickAddDefaults {
  title?: string;
  projectId?: string | null;
  type?: TaskType;
  priority?: Priority;
  status?: TaskStatus;
  scheduleDate?: string | null;
  visibility?: Visibility;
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
  changeStatus: (task: Task, status: TaskStatus) => Promise<void>;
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

  const changeStatus = useCallback(
    async (task: Task, status: TaskStatus) => {
      if (status === task.status) return;
      const patch: Partial<Task> = { status };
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
      await write(supabase().from("tasks").update(patch).eq("id", task.id), status === "completed" ? `${task.ref} completed` : "Status updated");
    },
    [ask, write],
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
      reschedule,
      setArchived,
    }),
    [openTask, closeTask, quickAdd, activity, changeStatus, reschedule, setArchived],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
