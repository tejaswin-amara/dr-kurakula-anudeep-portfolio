// Theme toggle. The page follows the system until the visitor presses the button; the first press flips
// the theme that is showing and stores the choice. A tiny inline script in <head> (BaseLayout) applies a
// stored choice before the first paint, so this file only handles presses, the button state and storage.
// Storage can throw (private modes, blocked cookies): the press still works for the open page then.

type Theme = "light" | "dark";

const THEME_KEY = "theme";
const isTheme = (v: unknown): v is Theme => v === "light" || v === "dark";

/** The theme showing now: the explicit choice on <html data-theme>, else the system setting. */
function effectiveTheme(): Theme {
  const set = document.documentElement.dataset.theme;
  if (isTheme(set)) return set;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Make `theme` the explicit choice for the page: attribute, theme-color meta tags. */
function apply(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  // One theme-color meta per scheme (data-scheme); only the one that matches the theme is active.
  for (const m of document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"][data-scheme]',
  ))
    m.media = m.dataset.scheme === theme ? "all" : "not all";
}

export function initThemeToggle(): void {
  const button = document.querySelector<HTMLButtonElement>("[data-theme-toggle]");
  if (!button) return;
  const sync = () => button.setAttribute("aria-pressed", String(effectiveTheme() === "dark"));

  button.addEventListener("click", () => {
    const next: Theme = effectiveTheme() === "dark" ? "light" : "dark";
    apply(next);
    sync();
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // storage blocked: the choice holds until the page is left
    }
  });

  // No explicit choice yet: a change of the system setting changes the theme, so the state follows it.
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", sync);
  // Another tab made a choice
  addEventListener("storage", (e) => {
    if (e.key === THEME_KEY && isTheme(e.newValue)) {
      apply(e.newValue);
      sync();
    }
  });
  sync();
}
