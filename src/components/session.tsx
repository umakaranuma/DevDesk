"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { todayIn } from "@/lib/dates";
import type { Profile, Role, Workspace } from "@/lib/types";

export interface SessionData {
  userId: string;
  profile: Profile;
  workspace: Workspace;
  role: Role;
  capacity: number;
  /** Server capabilities, so the UI can explain what is not configured yet. */
  adminReady: boolean;
  storageReady: boolean;
}

interface Session extends SessionData {
  tz: string;
  today: string;
  isAdmin: boolean;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ value, children }: { value: SessionData; children: ReactNode }) {
  const session = useMemo<Session>(() => {
    const tz = value.profile.timezone || value.workspace.timezone;
    return { ...value, tz, today: todayIn(tz), isAdmin: value.role === "owner" || value.role === "admin" };
  }, [value]);
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession outside the workspace");
  return session;
}
