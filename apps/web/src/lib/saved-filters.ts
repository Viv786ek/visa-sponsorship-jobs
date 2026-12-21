/** The job filters used last time, kept in this browser for the account that set them. */
const KEY = 'job-copilot-filters';
const SEARCH_LASTS_MS = 30 * 60_000;

export function readFilters<T extends { q?: string }>(owner: string): T | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    // Someone else signed in on this computer before: their filters are not yours.
    if (!saved || saved.owner !== owner) return null;
    // The words typed in the search box are for this sitting; an old search would look like an empty job list.
    return Date.now() - saved.at < SEARCH_LASTS_MS ? saved.filters : { ...saved.filters, q: '' };
  } catch {
    return null;
  }
}

export function writeFilters(owner: string, filters: object) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ owner, at: Date.now(), filters }));
  } catch {
    /* storage blocked */
  }
}

export function clearFilters() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
}
