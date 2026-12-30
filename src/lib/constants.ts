import type { DocumentCategory, Priority, RequirementStage, Severity, TaskStatus, TaskType } from "./types";

export type Tone = "neutral" | "primary" | "success" | "warning" | "danger" | "info";

export const STATUS_META: Record<TaskStatus, { label: string; tone: Tone }> = {
  inbox: { label: "Inbox", tone: "neutral" },
  backlog: { label: "Backlog", tone: "neutral" },
  planned: { label: "Planned", tone: "neutral" },
  in_progress: { label: "In progress", tone: "primary" },
  testing: { label: "Testing", tone: "info" },
  blocked: { label: "Blocked", tone: "warning" },
  on_hold: { label: "On hold", tone: "warning" },
  completed: { label: "Done", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
export const STATUSES = Object.keys(STATUS_META) as TaskStatus[];

export const PRIORITY_META: Record<Priority, { label: string; tone: Tone; rank: number }> = {
  urgent: { label: "Urgent", tone: "danger", rank: 0 },
  high: { label: "High", tone: "warning", rank: 1 },
  medium: { label: "Medium", tone: "neutral", rank: 2 },
  low: { label: "Low", tone: "neutral", rank: 3 },
};
export const PRIORITIES = Object.keys(PRIORITY_META) as Priority[];

export const TYPE_LABEL: Record<TaskType, string> = {
  feature: "Feature",
  bug: "Bug",
  improvement: "Improvement",
  research: "Research",
  testing: "Testing",
  deployment: "Deployment",
  documentation: "Documentation",
  maintenance: "Maintenance",
  meeting: "Meeting",
  other: "Other",
};
export const TYPES = Object.keys(TYPE_LABEL) as TaskType[];

export const SEVERITY_META: Record<Severity, { label: string; tone: Tone }> = {
  critical: { label: "Critical", tone: "danger" },
  high: { label: "High", tone: "warning" },
  medium: { label: "Medium", tone: "info" },
  low: { label: "Low", tone: "neutral" },
};

export const STAGE_META: Record<RequirementStage, { label: string; tone: Tone }> = {
  new: { label: "New", tone: "info" },
  clarifying: { label: "Clarifying", tone: "warning" },
  ready: { label: "Ready", tone: "success" },
  in_development: { label: "In development", tone: "primary" },
  delivered: { label: "Delivered", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  on_hold: { label: "On hold", tone: "neutral" },
};

export const CATEGORY_LABEL: Record<DocumentCategory, string> = {
  requirements: "Requirements",
  api: "API",
  database: "Database",
  ui_ux: "UI/UX",
  meeting_notes: "Meeting notes",
  testing: "Testing",
  deployment: "Deployment",
  decisions: "Technical decisions",
  other: "Other",
};

export const MANUAL_ACTIVITY_TYPES: Record<string, string> = {
  "manual.note": "Note",
  "manual.meeting": "Meeting",
  "manual.research": "Research",
  "manual.support": "Production support",
  "manual.management": "Management discussion",
  "manual.deployment": "Deployment (outside DevDesk)",
};

export const PROJECT_COLORS = ["#3F8F84", "#5B84B1", "#6E9B6B", "#B58E52", "#B9736A", "#8C7FB0", "#AD7590", "#6C7F85"];

/** Projects saved with the earlier, brighter palette are shown with its calmer counterpart. */
const OLD_COLORS: Record<string, string> = {
  "#4F46E5": "#3F8F84", "#0EA5E9": "#5B84B1", "#10B981": "#6E9B6B", "#F59E0B": "#B58E52",
  "#EF4444": "#B9736A", "#A855F7": "#8C7FB0", "#EC4899": "#AD7590", "#64748B": "#6C7F85",
};
export const projectColor = (color: string) => OLD_COLORS[color.toUpperCase()] ?? color;

export const OPEN_STATUSES: TaskStatus[] = ["inbox", "backlog", "planned", "in_progress", "testing", "blocked", "on_hold"];
export const isOpen = (status: TaskStatus) => status !== "completed" && status !== "cancelled";
