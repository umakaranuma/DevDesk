"use client";
/** Shows a report's text as a designed document instead of raw "##" and "-" marks. */
import {
  ArrowRight, Bug, CheckCircle2, CircleDot, Clock, FileText, GitBranch, OctagonAlert, Package, Rocket, RotateCcw, Zap,
  type LucideIcon,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { parseReport } from "@/lib/reports";
import { cx } from "./ui/kit";

const STYLES: [RegExp, LucideIcon, string][] = [
  [/^(completed|delivered)/i, CheckCircle2, "bg-success-soft text-success"],
  [/^resolved bugs/i, Bug, "bg-success-soft text-success"],
  [/^reopened/i, RotateCcw, "bg-warning-soft text-warning"],
  [/^in progress/i, CircleDot, "bg-info-soft text-info"],
  [/^blockers/i, OctagonAlert, "bg-warning-soft text-warning"],
  [/^unplanned/i, Zap, "bg-primary-soft text-primary"],
  [/^scope/i, GitBranch, "bg-info-soft text-info"],
  [/^deployments/i, Rocket, "bg-primary-soft text-primary"],
  [/^upcoming releases/i, Package, "bg-info-soft text-info"],
  [/^next/i, ArrowRight, "bg-primary-soft text-primary"],
  [/^time/i, Clock, "bg-surface-2 text-muted"],
];

const inline = (text: string) => <ReactMarkdown components={{ p: ({ children }) => <>{children}</> }}>{text}</ReactMarkdown>;

export function ReportDocument({ markdown }: { markdown: string }) {
  const sections = parseReport(markdown);
  if (!sections.length) return <p className="px-5 py-8 text-center text-sm text-subtle">This report is empty.</p>;

  return (
    <div className="divide-y divide-line">
      {sections.map((section, index) => {
        const [, Icon, tone] = STYLES.find(([test]) => test.test(section.heading ?? "")) ?? [null, FileText, "bg-surface-2 text-muted"];
        // A section that only says nothing happened stays on one quiet line.
        const empty = !section.items && /^(no\b.*|none)\b.*recorded\.?$/i.test(section.text);
        return (
          <section key={index} className="px-4 py-4 sm:px-5">
            {section.heading && (
              <header className="flex items-center gap-3">
                <span className={cx("grid size-8 shrink-0 place-items-center rounded-lg", empty ? "bg-surface-2 text-subtle" : tone)}>
                  <Icon className="size-4" aria-hidden />
                </span>
                <h3 className={cx("text-[15px] font-semibold", empty && "text-muted")}>{section.heading}</h3>
                {section.items && section.heading !== "Time" && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted">{section.items.length}</span>}
                {empty && <span className="ml-auto text-right text-[13px] text-subtle">{section.text}</span>}
              </header>
            )}
            {section.items ? (
              <ul className="mt-3 space-y-1.5 sm:pl-11">
                {section.items.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5 rounded-lg bg-surface-2/60 px-3 py-2.5 text-sm leading-6">
                    {item.ref ? (
                      <span className="shrink-0 rounded-md bg-surface px-1.5 font-mono text-xs font-semibold leading-6 text-primary">{item.ref}</span>
                    ) : (
                      <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-primary/60" aria-hidden />
                    )}
                    <span className="min-w-0 break-words">{inline(item.text)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              !empty && section.text && (
                <div className={cx("prose-devdesk", section.heading && "sm:pl-11")}>
                  <ReactMarkdown>{section.text}</ReactMarkdown>
                </div>
              )
            )}
          </section>
        );
      })}
    </div>
  );
}
