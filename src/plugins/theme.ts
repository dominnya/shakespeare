/**
 * Applies the theme picked in this browser. It lives in cookies rather than
 * storage so the server can render the page in it, without a flash of the
 * default palette.
 */
export default defineNuxtPlugin(() => {
  const options = {
    maxAge: 60 * 60 * 24 * 400,
    sameSite: "lax",
    path: "/",
    // Plain values, decoded & validated below
    encode: (value: string) => value,
    decode: (value: string) => value,
  } as const;
  const nameCookie = useCookie<string | null>("theme", options);
  const customCookie = useCookie<string | null>("theme-custom", options);

  const { theme, palette } = useTheme();
  if (import.meta.server)
    theme.value = {
      name: parseThemeName(nameCookie.value),
      custom: decodePalette(customCookie.value),
    };

  if (import.meta.client)
    watch(
      theme,
      ({ name, custom }) => {
        nameCookie.value = name === DEFAULT_THEME ? null : name;
        customCookie.value = custom ? encodePalette(custom) : null;
      },
      { deep: true },
    );

  useHead({
    htmlAttrs: { style: () => paletteStyle(palette.value) },
    meta: [{ name: "theme-color", content: () => palette.value.background }],
  });
});
