/** Light by default; dark if the person chose it. Remembered on this device. */
export type Theme = "light" | "dark";
const KEY = "hih-theme";

export function savedTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* storage off: this visit only */
  }
}
