"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Toaster } from "sonner";
import { SessionProvider, type SessionData } from "./session";
import { AppShell } from "./shell/app-shell";
import { AskProvider } from "./ui/overlay";
import { WorkspaceUIProvider } from "./workspace-ui";

export function Workspace({ session, children }: { session: SessionData; children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: true } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <SessionProvider value={session}>
        <AskProvider>
          <WorkspaceUIProvider>
            <AppShell>{children}</AppShell>
          </WorkspaceUIProvider>
        </AskProvider>
      </SessionProvider>
      <Toaster
        position="bottom-right"
        closeButton
        toastOptions={{ style: { background: "var(--surface)", color: "var(--ink)", border: "1px solid var(--line)" } }}
      />
    </QueryClientProvider>
  );
}
