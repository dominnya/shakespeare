import type { EmbedSettings } from "#shared/utils/embed";

export type SlugType = "classic" | "pronounceable" | "numbers";

/**
 * What copied links point at: the upload's page, the file itself, or the
 * file for audio only (Discord only plays audio from direct links).
 */
export type LinkMode = "page" | "audio" | "file";

export interface UploaderSettings {
  slugType: SlugType;
  slugLength: number;
  link: LinkMode;
  embed: EmbedSettings;
}

const STORAGE_KEY = "shakespeare:uploader";

function defaults(): UploaderSettings {
  return {
    slugType: "classic",
    slugLength: 4,
    link: "page",
    embed: defaultEmbed(),
  };
}

/**
 * Link style & preview settings, shared by the ShareX config creator and
 * browser uploads. Remembered per browser.
 */
export function useUploaderSettings() {
  const settings = useState<UploaderSettings>("uploader-settings", defaults);
  const loaded = useState("uploader-settings-loaded", () => false);

  onMounted(() => {
    if (loaded.value) return;
    loaded.value = true;
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      if (stored) {
        settings.value = {
          slugType: ["classic", "pronounceable", "numbers"].includes(
            stored.slugType,
          )
            ? stored.slugType
            : "classic",
          slugLength: Math.min(Math.max(Number(stored.slugLength) || 4, 3), 32),
          link: ["audio", "file"].includes(stored.link) ? stored.link : "page",
          embed: sanitizeEmbed(stored.embed) ?? defaultEmbed(),
        };
      }
    } catch {
      // Storage can be unavailable (private mode); defaults still work
    }
  });

  // Registered by every consumer so saving outlives any single component
  if (import.meta.client)
    watch(
      settings,
      value => {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
        } catch {}
      },
      { deep: true },
    );

  /** Query parameters for `POST /api/files`. */
  const params = computed<Record<string, string>>(() => ({
    type: settings.value.slugType,
    length: String(settings.value.slugLength),
    ...(settings.value.link !== "page" && { link: settings.value.link }),
    ...embedToParams(settings.value.embed),
  }));

  function reset() {
    settings.value = defaults();
  }

  return { settings, params, reset };
}
