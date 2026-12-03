// Theme preference shared by the boot script (server layout) and the client hook.
export type ThemePref = "light" | "dark" | "system";
export const THEME_STORAGE_KEY = "sb_theme";
export const THEME_PREFS: ThemePref[] = ["light", "dark", "system"];

/** Runs before first paint so a stored dark preference does not flash light. Default stays "light". */
export const THEME_BOOT_SCRIPT = `(function(){try{var p=localStorage.getItem("${THEME_STORAGE_KEY}")||"light";var d=p==="dark"||(p==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.setAttribute("data-theme",d?"dark":"light");}catch(e){}})();`;
