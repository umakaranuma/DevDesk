"use client";
import { AlertTriangle, Loader2, type LucideIcon } from "lucide-react";
import {
  useEffect,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import type { Tone } from "@/lib/constants";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/* ---------------------------------------------------------------- Buttons */
type Variant = "primary" | "secondary" | "ghost" | "danger" | "soft";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-primary text-on-primary shadow-sm hover:bg-primary-hover",
  secondary: "border border-line bg-surface text-ink shadow-sm hover:bg-surface-2",
  ghost: "text-muted hover:bg-surface-2 hover:text-ink",
  danger: "bg-danger-soft text-danger hover:brightness-95",
  soft: "bg-primary-soft text-primary hover:brightness-95",
};

export function buttonClass(variant: Variant = "secondary", size: "sm" | "md" | "icon" = "md") {
  return cx(
    "inline-flex select-none items-center justify-center gap-2 rounded-lg font-medium transition duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
    size === "sm" && "h-8 px-3 text-[13px]",
    size === "md" && "h-10 px-4 text-sm",
    size === "icon" && "size-9 shrink-0",
    VARIANTS[variant],
  );
}

export function Button({
  variant = "secondary",
  size = "md",
  busy,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "icon"; busy?: boolean }) {
  return (
    <button type={type} className={cx(buttonClass(variant, size), className)} disabled={disabled || busy} {...props}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/* ----------------------------------------------------------------- Fields */
const CONTROL =
  "w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink shadow-sm transition focus:border-primary focus:outline-none focus:ring-3 focus:ring-primary/15 disabled:opacity-60";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(CONTROL, "h-10", className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(CONTROL, "py-2 leading-relaxed", className)} rows={3} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(CONTROL, "h-10 pr-8", className)} {...props}>
      {children}
    </select>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1.5 block text-[13px] font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-subtle">{hint}</span>}
    </label>
  );
}

/* ----------------------------------------------------------------- Badges */
const TONES: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted",
  primary: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
};

export function Badge({ tone = "neutral", icon: Icon, children, className }: {
  tone?: Tone; icon?: LucideIcon; children: ReactNode; className?: string;
}) {
  return (
    <span className={cx("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", TONES[tone], className)}>
      {Icon && <Icon className="size-3" aria-hidden />}
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ Cards */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx("rounded-xl border border-line bg-surface shadow-card", className)}>{children}</section>;
}

export function CardHeader({ title, icon: Icon, action, count }: {
  title: ReactNode; icon?: LucideIcon; action?: ReactNode; count?: number;
}) {
  return (
    <header className="flex min-h-13 items-center gap-2.5 px-4 pt-3 pb-1 sm:px-5">
      {Icon && <Icon className="size-[18px] text-primary" aria-hidden />}
      <h2 className="text-[15px] font-bold tracking-tight">{title}</h2>
      {count !== undefined && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted">{count}</span>}
      <div className="ml-auto flex items-center gap-1.5">{action}</div>
    </header>
  );
}

export function StatCard({ label, value, hint, icon: Icon, tone = "primary" }: {
  label: string; value: ReactNode; hint?: string; icon: LucideIcon; tone?: Tone;
}) {
  return (
    <Card className="group relative overflow-hidden p-4 transition hover:-translate-y-0.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-subtle">{label}</p>
          <p className="mt-1 text-[28px] font-bold leading-none tracking-tight tabular-nums">{value}</p>
        </div>
        <span className={cx("grid size-10 shrink-0 place-items-center rounded-xl", TONES[tone])}>
          <Icon className="size-5" aria-hidden />
        </span>
      </div>
      {hint && <p className="mt-2 truncate text-xs text-subtle">{hint}</p>}
    </Card>
  );
}

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function ProgressRing({ value, size = 76, children }: { value: number; size?: number; children?: ReactNode }) {
  const radius = (size - 8) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth="7" className="stroke-white/20" />
        <circle
          cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth="7" strokeLinecap="round"
          className="stroke-white transition-[stroke-dashoffset] duration-700"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - Math.min(1, Math.max(0, value)))}
        />
      </svg>
      <div className="absolute text-center">{children}</div>
    </div>
  );
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-primary-soft font-bold text-primary"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      title={name}
      aria-hidden
    >
      {initials}
    </span>
  );
}

/* ----------------------------------------------------------------- States */
export function EmptyState({ icon: Icon, title, description, action }: {
  icon: LucideIcon; title: string; description?: string; action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
        <Icon className="size-6" aria-hidden />
      </span>
      <p className="font-semibold">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-subtle">{description}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-lg bg-surface-2", className)} />;
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-5" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-11" />)}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center" role="alert">
      <AlertTriangle className="mb-2 size-8 text-danger" aria-hidden />
      <p className="font-semibold">Could not load this</p>
      <p className="mt-1 max-w-sm text-sm text-subtle">{error instanceof Error ? error.message : "Something went wrong."}</p>
      <Button className="mt-4" onClick={retry}>Try again</Button>
    </div>
  );
}

/** Loading, error and retry states for one or more queries. */
export function Loadable({ queries, rows, children }: {
  queries: { isPending: boolean; error: unknown; refetch: () => unknown }[];
  rows?: number;
  children: ReactNode;
}) {
  const failed = queries.find((q) => q.error);
  if (failed) return <ErrorState error={failed.error} retry={() => queries.forEach((q) => q.refetch())} />;
  if (queries.some((q) => q.isPending)) return <ListSkeleton rows={rows} />;
  return <>{children}</>;
}

/* ------------------------------------------------------------ Page layout */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · DevDesk`;
  }, [title]);
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-subtle">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; icon?: LucideIcon }[];
  label: string;
}) {
  return (
    <div className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface-2 p-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            "flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold transition",
            value === o.value ? "bg-surface text-primary shadow-sm" : "text-muted hover:text-ink",
          )}
        >
          {o.icon && <o.icon className="size-4" aria-hidden />}
          {o.label}
        </button>
      ))}
    </div>
  );
}
