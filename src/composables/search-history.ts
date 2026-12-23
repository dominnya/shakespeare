const STORAGE_KEY = "shakespeare:search-history";
const LIMIT = 10;

/** Searches made in this browser, newest first, like Discord's. */
export function useSearchHistory() {
  const history = useState<string[]>("search-history", () => []);

  onMounted(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
      if (Array.isArray(stored))
        history.value = stored
          .filter(entry => typeof entry === "string")
          .slice(0, LIMIT);
    } catch {
      // Storage can be unavailable (private mode); history just won't stick
    }
  });

  function save(entries: string[]) {
    history.value = entries;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {}
  }

  /** Moves a search to the top, adding it if it's new. */
  function remember(search: string) {
    if (search && search !== history.value[0])
      save(
        [search, ...history.value.filter(entry => entry !== search)].slice(
          0,
          LIMIT,
        ),
      );
  }

  return { history, remember, clear: () => save([]) };
}
