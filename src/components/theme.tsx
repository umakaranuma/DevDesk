"use client";
import { useEffect, useState } from "react";

export type Theme = "light" | "dark" | "system";
const KEY = "devdesk-theme";

/** Runs before first paint so there is no flash of the wrong theme. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="dark"||((!t||t==="system")&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

function apply(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function useTheme() {
  const [theme, setState] = useState<Theme>("system");
  useEffect(() => {
    const read = () => {
      const stored = (localStorage.getItem(KEY) as Theme | null) ?? "system";
      setState(stored);
      apply(stored);
    };
    read();
    const media = matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", read);
    window.addEventListener(KEY, read);
    return () => {
      media.removeEventListener("change", read);
      window.removeEventListener(KEY, read);
    };
  }, []);
  const setTheme = (next: Theme) => {
    localStorage.setItem(KEY, next);
    window.dispatchEvent(new Event(KEY));
  };
  return { theme, setTheme };
}
