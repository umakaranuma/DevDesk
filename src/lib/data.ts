"use client";
/** Typed reads. Row level security filters every result to what the signed-in user may see. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/session";
import { supabase } from "./supabase/client";
import type {
  Activity, DailyPlan, DayNote, DocumentRecord, DocumentVersion, Invitation, Member, Milestone, Project, ProjectMember,
  ProjectModule, Publication, Release, Report, Requirement, RequirementVersion, Subtask, TaskNote, TaskRow, TimeEntry,
} from "./types";

interface DbError {
  message: string;
  code?: string;
}

export function friendlyError(error: DbError): string {
  if (error.code === "42501" && /row-level security|permission denied/.test(error.message)) {
    return "You don't have permission to do that.";
  }
  if (error.code === "23505" && /duplicate key/.test(error.message)) return "That already exists.";
  if (/Failed to fetch|NetworkError/i.test(error.message)) return "You appear to be offline. Your change was not saved.";
  return error.message;
}

export async function must<T>(query: PromiseLike<{ data: unknown; error: DbError | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(friendlyError(error));
  return data as T;
}

/** Supabase returns at most 1000 rows per request, so long histories are read page by page. */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: DbError | null }>,
  max = 10000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const batch = await must<T[]>(page(from, from + 999));
    rows.push(...batch);
    if (batch.length < 1000) break;
  }
  return rows;
}

/** Runs a write, reports failures, and refreshes every view so they stay in step. */
export function useWrite() {
  const client = useQueryClient();
  return useCallback(
    async <T = unknown>(
      query: PromiseLike<{ data: unknown; error: DbError | null }>,
      success?: string,
    ): Promise<{ ok: true; data: T } | { ok: false }> => {
      const { data, error } = await query;
      if (error) {
        toast.error(friendlyError(error));
        return { ok: false };
      }
      if (success) toast.success(success);
      await client.invalidateQueries();
      return { ok: true, data: data as T };
    },
    [client],
  );
}

export function useRefresh() {
  const client = useQueryClient();
  return useCallback(() => client.invalidateQueries(), [client]);
}

const TASK_SELECT = "*, project:projects(id, name, code, color), module:project_modules(id, name), subtasks:task_subtasks(id, is_done)";

export function useTasks(options: { archived?: boolean } = {}) {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["tasks", !!options.archived],
    queryFn: () =>
      fetchAll<TaskRow>((from, to) => {
        let q = supabase().from("tasks").select(TASK_SELECT).eq("workspace_id", workspace.id);
        q = options.archived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
        return q.order("sort_order").order("created_at", { ascending: false }).order("id").range(from, to);
      }),
  });
}

export function useTask(id: string | null) {
  return useQuery({
    queryKey: ["task", id],
    enabled: !!id,
    queryFn: () => must<TaskRow | null>(supabase().from("tasks").select(TASK_SELECT).eq("id", id!).maybeSingle()),
  });
}

export function useSubtasks(taskId: string) {
  return useQuery({
    queryKey: ["subtasks", taskId],
    queryFn: () => must<Subtask[]>(supabase().from("task_subtasks").select("*").eq("task_id", taskId).order("position").order("created_at")),
  });
}

export function useNotes(taskId: string) {
  return useQuery({
    queryKey: ["notes", taskId],
    queryFn: () =>
      must<TaskNote[]>(supabase().from("task_notes").select("*").eq("task_id", taskId).is("archived_at", null).order("created_at", { ascending: false })),
  });
}

export function useTaskActivity(taskId: string) {
  return useQuery({
    queryKey: ["activity", "task", taskId],
    queryFn: () =>
      must<Activity[]>(supabase().from("activity_logs").select("*").eq("task_id", taskId).is("archived_at", null).order("occurred_at", { ascending: false }).limit(100)),
  });
}

export function useTaskTime(taskId: string) {
  return useQuery({
    queryKey: ["time", taskId],
    queryFn: () => must<TimeEntry[]>(supabase().from("time_entries").select("*").eq("task_id", taskId).order("start_at", { ascending: false })),
  });
}

export function useTaskDocuments(taskId: string) {
  return useQuery({
    queryKey: ["task-documents", taskId],
    queryFn: () =>
      must<{ document: DocumentRecord }[]>(supabase().from("document_task_links").select("document:documents(*)").eq("task_id", taskId)),
  });
}

export function useProjects() {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["projects"],
    queryFn: () => must<Project[]>(supabase().from("projects").select("*").eq("workspace_id", workspace.id).order("name")),
  });
}

export function useModules() {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["modules"],
    queryFn: () => must<ProjectModule[]>(supabase().from("project_modules").select("*").eq("workspace_id", workspace.id).order("position").order("name")),
  });
}

export function useGrants() {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["grants"],
    queryFn: () =>
      must<ProjectMember[]>(supabase().from("project_members").select("project_id, user_id, permission, revoked_at").eq("workspace_id", workspace.id).is("revoked_at", null)),
  });
}

/** Projects the user may add shared work to. */
export function useMyProjects() {
  const { userId } = useSession();
  const projects = useProjects();
  const grants = useGrants();
  const mine = (grants.data ?? []).filter((g) => g.user_id === userId);
  const visible = (projects.data ?? []).filter((p) => mine.some((g) => g.project_id === p.id));
  const editable = visible.filter((p) => mine.some((g) => g.project_id === p.id && g.permission === "editor"));
  return { projects, grants, visible, editable, isPending: projects.isPending || grants.isPending, error: projects.error ?? grants.error };
}

export function useMembers() {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["members"],
    queryFn: () =>
      must<Member[]>(supabase().from("workspace_members").select("*, profile:profiles!workspace_members_user_id_fkey(*)").eq("workspace_id", workspace.id).order("created_at")),
  });
}

export function useInvitations(enabled: boolean) {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["invitations"],
    enabled,
    queryFn: () =>
      must<Invitation[]>(
        supabase()
          .from("invitations")
          .select("id, invited_email, display_name, invited_role, auth_user_id, expires_at, status, created_at")
          .eq("workspace_id", workspace.id)
          .eq("status", "pending"),
      ),
  });
}

export function useDayPlan(date: string) {
  const { workspace, userId } = useSession();
  return useQuery({
    queryKey: ["plan", date],
    queryFn: () =>
      must<DailyPlan | null>(
        supabase()
          .from("daily_plans")
          .select("id, plan_date, review_status, notes, entries:daily_plan_tasks(task_id, is_focus, position, removed_at)")
          .eq("workspace_id", workspace.id)
          .eq("user_id", userId)
          .eq("plan_date", date)
          .maybeSingle(),
      ),
  });
}

/** Events between two UTC instants: the user's own, plus shared history they may see. */
export function useActivities(from: string, to: string, options: { onlyMine?: boolean; limit?: number } = {}) {
  const { workspace, userId } = useSession();
  const { onlyMine = true, limit = 1000 } = options;
  return useQuery({
    queryKey: ["activity", from, to, onlyMine, limit],
    queryFn: () => {
      let q = supabase()
        .from("activity_logs")
        .select("*")
        .eq("workspace_id", workspace.id)
        .is("archived_at", null)
        .gte("occurred_at", from)
        .lt("occurred_at", to);
      if (onlyMine) q = q.eq("actor_id", userId);
      return must<Activity[]>(q.order("occurred_at", { ascending: false }).limit(limit));
    },
  });
}

export function useRecentActivity(limit = 8) {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["activity", "recent", limit],
    queryFn: () =>
      must<Activity[]>(
        supabase().from("activity_logs").select("*").eq("workspace_id", workspace.id).is("archived_at", null).order("occurred_at", { ascending: false }).limit(limit),
      ),
  });
}

export function useRunningTimer() {
  const { userId } = useSession();
  return useQuery({
    queryKey: ["timer"],
    queryFn: () =>
      must<(TimeEntry & { task: { ref: string; title: string } | null }) | null>(
        supabase().from("time_entries").select("*, task:tasks(ref, title)").eq("user_id", userId).is("end_at", null).maybeSingle(),
      ),
  });
}

/** My day notes, newest day first. */
export function useDayNotes() {
  const { workspace, userId } = useSession();
  return useQuery({
    queryKey: ["day-notes"],
    queryFn: () =>
      fetchAll<DayNote>((from, to) =>
        supabase()
          .from("day_notes")
          .select("*")
          .eq("workspace_id", workspace.id)
          .eq("user_id", userId)
          .is("archived_at", null)
          .order("note_date", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      ),
  });
}

/** True while the database still needs supabase/migrations/0006, so the app can say so. */
export function useDbUpdateNeeded() {
  return (
    useQuery({
      queryKey: ["db-update"],
      staleTime: 5 * 60_000,
      queryFn: async () => {
        const { error } = await supabase().from("day_notes").select("id").limit(1);
        return error?.code === "PGRST205" || error?.code === "42P01";
      },
    }).data === true
  );
}

export function useRequirements() {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["requirements"],
    queryFn: () =>
      must<(Requirement & { versions: RequirementVersion[]; requirement_tasks: { task_id: string }[] })[]>(
        supabase()
          .from("requirements")
          .select("*, versions:requirement_versions(*), requirement_tasks(task_id)")
          .eq("workspace_id", workspace.id)
          .is("archived_at", null)
          .order("updated_at", { ascending: false }),
      ),
  });
}

export function useDocuments() {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["documents"],
    queryFn: () =>
      must<DocumentRecord[]>(
        supabase().from("documents").select("*").eq("workspace_id", workspace.id).is("archived_at", null).order("updated_at", { ascending: false }).limit(1000),
      ),
  });
}

export function useDocumentSearch(query: string) {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["document-search", query],
    enabled: query.trim().length > 1,
    queryFn: () => must<DocumentRecord[]>(supabase().rpc("search_documents", { p_workspace: workspace.id, p_query: query.trim() })),
  });
}

export function useDocument(id: string) {
  return useQuery({
    queryKey: ["document", id],
    queryFn: () =>
      must<(DocumentRecord & { versions: DocumentVersion[] }) | null>(
        supabase()
          .from("documents")
          .select("*, versions:document_versions!document_versions_document_id_workspace_id_fkey(*, file:files(id, original_name, mime_type, bytes, status))")
          .eq("id", id)
          .maybeSingle(),
      ),
  });
}

export function useMilestones() {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["milestones"],
    queryFn: () =>
      must<Milestone[]>(supabase().from("milestones").select("*, milestone_tasks(task_id)").eq("workspace_id", workspace.id).order("target_date", { nullsFirst: false })),
  });
}

export function useReleases() {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["releases"],
    queryFn: () =>
      must<Release[]>(
        supabase()
          .from("releases")
          .select("*, release_checks(*), release_tasks(task_id), deployments(*)")
          .eq("workspace_id", workspace.id)
          .order("created_at", { ascending: false }),
      ),
  });
}

export function useReports() {
  const { workspace, userId } = useSession();
  return useQuery({
    queryKey: ["reports"],
    queryFn: () =>
      must<Report[]>(
        supabase().from("reports").select("*").eq("workspace_id", workspace.id).eq("user_id", userId).is("archived_at", null).order("created_at", { ascending: false }).limit(200),
      ),
  });
}

export function usePublications() {
  const { workspace } = useSession();
  return useQuery({
    queryKey: ["publications"],
    queryFn: () =>
      must<Publication[]>(
        supabase().from("report_publications").select("*").eq("workspace_id", workspace.id).order("published_at", { ascending: false }).limit(200),
      ),
  });
}
