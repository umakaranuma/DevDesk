export type Role = "owner" | "admin" | "developer" | "manager";
export type MemberStatus = "invited" | "active" | "suspended" | "deactivated";
export type Visibility = "private" | "project";
export type Permission = "viewer" | "editor";
export type Priority = "urgent" | "high" | "medium" | "low";
export type Severity = "critical" | "high" | "medium" | "low";
export type TaskStatus =
  | "inbox" | "backlog" | "planned" | "in_progress" | "testing" | "blocked" | "on_hold" | "completed" | "cancelled";
export type TaskType =
  | "feature" | "bug" | "improvement" | "research" | "testing" | "deployment" | "documentation" | "maintenance" | "meeting" | "other";
export type RequirementStage =
  | "new" | "clarifying" | "ready" | "in_development" | "delivered" | "rejected" | "on_hold";
export type ReportType = "daily" | "weekly" | "monthly";

export interface Profile {
  id: string;
  email: string;
  display_name: string;
  username_normalized: string;
  timezone: string;
  last_active_at: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  owner_id: string;
  timezone: string;
  week_start: number;
  working_days: number[];
}

export interface Member {
  workspace_id: string;
  user_id: string;
  role: Role;
  status: MemberStatus;
  activated_at: string | null;
  suspended_at: string | null;
  profile: Profile;
}

export interface Preferences {
  user_id: string;
  theme: "light" | "dark" | "system";
  day_capacity_min: number;
}

export interface Project {
  id: string;
  workspace_id: string;
  code: string;
  name: string;
  description: string;
  status: "active" | "on_hold" | "completed" | "archived";
  start_date: string | null;
  target_date: string | null;
  color: string;
}

export interface ProjectModule {
  id: string;
  project_id: string;
  workspace_id: string;
  name: string;
  position: number;
}

export interface ProjectMember {
  project_id: string;
  user_id: string;
  permission: Permission;
  revoked_at: string | null;
}

export interface BugDetails {
  steps?: string;
  expected?: string;
  actual?: string;
  environment?: string;
}

export interface Task {
  id: string;
  workspace_id: string;
  ref: string;
  owner_user_id: string;
  visibility: Visibility;
  assignee_id: string | null;
  project_id: string | null;
  module_id: string | null;
  title: string;
  description: string;
  acceptance_criteria: string;
  type: TaskType;
  status: TaskStatus;
  priority: Priority;
  source: string;
  schedule_date: string | null;
  due_date: string | null;
  estimate_min: number | null;
  completed_at: string | null;
  blocked_reason: string | null;
  blocked_by: string | null;
  prior_status: TaskStatus | null;
  followup_date: string | null;
  resolution_note: string | null;
  cancel_reason: string | null;
  severity: Severity | null;
  bug_details: BugDetails;
  archived_at: string | null;
  sort_order: number;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface TaskRow extends Task {
  project: Pick<Project, "id" | "name" | "code" | "color"> | null;
  module: { id: string; name: string } | null;
  subtasks: { id: string; is_done: boolean }[];
}

export interface Subtask {
  id: string;
  task_id: string;
  title: string;
  is_done: boolean;
  position: number;
}

export interface TaskNote {
  id: string;
  task_id: string;
  author_id: string;
  body: string;
  edited_at: string | null;
  created_at: string;
}

export interface Activity {
  id: string;
  workspace_id: string;
  actor_id: string;
  visibility: Visibility;
  entity_type: string;
  entity_id: string | null;
  task_id: string | null;
  project_id: string | null;
  event_type: string;
  occurred_at: string;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  title: string;
  body: string | null;
  severity: Severity | null;
  duration_min: number | null;
  source: "system" | "manual";
  archived_at: string | null;
}

export interface TimeEntry {
  id: string;
  task_id: string | null;
  start_at: string;
  end_at: string | null;
  duration_min: number;
  source: "timer" | "manual";
  notes: string;
}

export interface PlanEntry {
  task_id: string;
  is_focus: boolean;
  position: number;
}

export interface DailyPlan {
  id: string;
  plan_date: string;
  review_status: "open" | "reviewed";
  notes: string;
  entries: (PlanEntry & { removed_at: string | null })[];
}

export interface DayNote {
  id: string;
  workspace_id: string;
  user_id: string;
  note_date: string;
  body: string;
  important: boolean;
  project_id: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Requirement {
  id: string;
  workspace_id: string;
  ref: string;
  owner_user_id: string;
  visibility: Visibility;
  project_id: string | null;
  title: string;
  requested_by: string;
  contact: string;
  source: string;
  received_date: string;
  priority: Priority;
  stage: RequirementStage;
  current_revision: number;
  delivered_at: string | null;
  delivery_evidence: string | null;
  archived_at: string | null;
  updated_at: string;
}

export interface RequirementVersion {
  requirement_id: string;
  version_no: number;
  description: string;
  acceptance_criteria: string;
  estimate_min: number | null;
  target_date: string | null;
  change_reason: string;
  approval_context: string;
  impact: string;
  created_at: string;
}

export type DocumentCategory =
  | "requirements" | "api" | "database" | "ui_ux" | "meeting_notes" | "testing" | "deployment" | "decisions" | "other";

export interface FileRecord {
  id: string;
  original_name: string;
  mime_type: string;
  bytes: number;
  status: "pending" | "ready" | "failed" | "quarantined";
}

export interface DocumentRecord {
  id: string;
  workspace_id: string;
  owner_user_id: string;
  visibility: Visibility;
  project_id: string | null;
  title: string;
  category: DocumentCategory;
  tags: string[];
  kind: "note" | "file";
  current_version_id: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentVersion {
  id: string;
  document_id: string;
  version_no: number;
  body_markdown: string | null;
  file_id: string | null;
  change_note: string;
  created_at: string;
  file: FileRecord | null;
}

export interface Milestone {
  id: string;
  workspace_id: string;
  project_id: string;
  title: string;
  outcome: string;
  target_date: string | null;
  status: "planned" | "active" | "done" | "cancelled";
  milestone_tasks: { task_id: string }[];
}

export interface ReleaseCheck {
  id: string;
  title: string;
  required: boolean;
  position: number;
  checked_at: string | null;
}

export interface Deployment {
  id: string;
  release_id: string;
  environment: "dev" | "staging" | "production";
  attempted_at: string;
  result: "success" | "failed" | "rolled_back";
  reference: string;
  notes: string;
  actor_id: string;
}

export interface Release {
  id: string;
  workspace_id: string;
  project_id: string;
  version: string;
  title: string;
  target_date: string | null;
  status: "draft" | "ready" | "released" | "cancelled";
  notes: string;
  release_checks: ReleaseCheck[];
  release_tasks: { task_id: string }[];
  deployments: Deployment[];
}

export interface Report {
  id: string;
  project_id: string | null;
  report_type: ReportType;
  period_start: string;
  period_end: string;
  revision_no: number;
  title: string;
  edited_body: string;
  snapshot: Record<string, unknown>;
  created_at: string;
}

export interface Publication {
  id: string;
  report_id: string;
  project_id: string;
  published_by: string;
  published_at: string;
  report_type: ReportType;
  period_start: string;
  period_end: string;
  title: string;
  redacted_body: string;
  revoked_at: string | null;
}

export interface Invitation {
  id: string;
  invited_email: string;
  display_name: string;
  invited_role: Role;
  auth_user_id: string;
  expires_at: string;
  status: "pending" | "accepted" | "revoked";
  created_at: string;
}
