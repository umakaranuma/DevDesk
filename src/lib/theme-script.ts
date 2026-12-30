export const THEME_KEY = "devdesk-theme";

/**
 * Runs before first paint so there is no flash of the wrong theme. Kept outside the
 * "use client" module so the server layout receives the string itself.
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="dark"||((!t||t==="system")&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;
