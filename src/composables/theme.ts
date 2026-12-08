/**
 * The theme picked in this browser, restored from cookies by the theme
 * plugin so the server renders pages already in it.
 */
export function useTheme() {
  const theme = useState<ThemeState>("theme", () => ({
    name: DEFAULT_THEME,
    custom: null,
  }));
  const palette = computed(() => themePalette(theme.value));
  return { theme, palette };
}
