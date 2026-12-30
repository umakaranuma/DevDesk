"use client";

/**
 * A script that runs while the server HTML is parsed, before React loads. On the client it is
 * typed as plain text, so React does not warn about rendering a script it would never run.
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
