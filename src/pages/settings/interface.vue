<script lang="ts" setup>
const { theme, palette } = useTheme();

const choices = computed(() => [
  ...THEME_PRESETS.map(({ id, label, palette }) => ({ id, label, palette })),
  // Before it's first picked, the custom theme would start as the current one
  {
    id: "custom" as const,
    label: "Custom",
    palette: theme.value.custom ?? palette.value,
  },
]);

function choose(name: ThemeName) {
  if (name === "custom" && !theme.value.custom)
    theme.value.custom = { ...palette.value };
  theme.value.name = name;
}

function startFrom(id: ThemePresetId) {
  theme.value.custom = { ...presetPalette(id) };
}
</script>
<template>
  <div>
    <UiSettingsSection
      title="Theme"
      description="Saved in this browser only, other devices keep their own."
    >
      <div class="themes" role="radiogroup" aria-label="Theme">
        <label v-for="choice in choices" :key="choice.id" class="theme">
          <input
            type="radio"
            name="theme"
            :value="choice.id"
            :checked="theme.name === choice.id"
            @change="choose(choice.id)"
          />
          <!-- A tiny page drawn in the theme's own colours -->
          <span class="preview" aria-hidden="true">
            <span class="mock" :style="paletteStyle(choice.palette)">
              <span class="mock-header">
                <span class="mock-avatar" />
                <span class="mock-lines">
                  <span class="mock-line primary" />
                  <span class="mock-line dimmed" />
                </span>
              </span>
              <span class="mock-footer">
                <span class="mock-line secondary" />
                <span class="mock-button" />
              </span>
            </span>
          </span>
          <span class="theme-name">{{ choice.label }}</span>
        </label>
      </div>
    </UiSettingsSection>

    <UiSettingsSection
      v-if="theme.name === 'custom' && theme.custom"
      title="Custom palette"
      description="Colours apply as you pick them."
    >
      <div class="start-from">
        <span class="start-label">Start from a preset</span>
        <div class="chips">
          <button
            v-for="preset in THEME_PRESETS"
            :key="preset.id"
            type="button"
            class="chip"
            @click="startFrom(preset.id)"
          >
            <span
              class="chip-swatch"
              :style="{
                background: `linear-gradient(135deg, ${preset.palette.background} 50%, ${preset.palette.secondary} 50%)`,
              }"
            />
            {{ preset.label }}
          </button>
        </div>
      </div>

      <div v-for="group in PALETTE_GROUPS" :key="group.label" class="group">
        <h3 class="subheading">{{ group.label }}</h3>
        <div class="colors">
          <label
            v-for="{ token, label } in group.tokens"
            :key="token"
            class="color"
          >
            <input
              v-model="theme.custom[token]"
              type="color"
              :name="token"
              class="swatch"
            />
            <span class="color-label">{{ label }}</span>
            <code class="color-value">{{
              theme.custom[token].toUpperCase()
            }}</code>
          </label>
        </div>
      </div>
    </UiSettingsSection>
  </div>
</template>
<style lang="stylus" scoped>
.themes
  display grid
  grid-template-columns repeat(4, minmax(0, 1fr))
  gap ss-md-15 ss-md-12

  @media screen and (max-width 468px)
    grid-template-columns repeat(2, minmax(0, 1fr))

.theme
  position relative
  display flex
  flex-direction column
  gap ss-sm-7
  cursor pointer

  // Focusable for the keyboard, but the preview is what shows
  input
    position absolute
    width 1px
    height 1px
    opacity 0
    pointer-events none

  &:hover .theme-name
    color cs-secondary

  &:has(input:focus-visible) .preview
    outline-color cs-dimmed

  &:has(input:checked)
    .preview
      outline-color cs-primary

    .theme-name
      color cs-primary

// Draws the selection ring in the page's colours, the mock inside uses the
// theme's own
.preview
  display block
  border-radius rs-md-6
  outline 2px solid transparent
  outline-offset 2px
  transition outline-color .2s ease

.mock
  display flex
  flex-direction column
  justify-content space-between
  gap ss-sm-10
  aspect-ratio 16 / 10
  padding ss-sm-10
  border 1px solid cs-outline
  border-radius rs-md-6
  background-color cs-background

.mock-header
  display flex
  align-items center
  gap ss-xs-5

.mock-avatar
  flex-shrink 0
  width 14px
  height 14px
  border-radius rs-circle
  background-color cs-dimmed

.mock-lines
  display flex
  flex-direction column
  gap ss-xs-3
  flex-grow 1

.mock-line
  display block
  height 4px
  border-radius 2px

  &.primary
    width 70%
    background-color cs-primary

  &.secondary
    width 45%
    background-color cs-secondary

  &.dimmed
    width 45%
    background-color cs-dimmed

.mock-footer
  display flex
  align-items center
  justify-content space-between
  padding-top ss-xs-5
  border-top 1px solid cs-outline

.mock-button
  width 22px
  height 8px
  border-radius 2px
  background-color cs-secondary

.theme-name
  font-size fs-md-14
  color cs-dimmed
  text-align center
  transition color .2s ease

.start-from
  display flex
  flex-direction column
  gap ss-sm-7

.start-label
  font-size fs-md-14
  color cs-dimmed

.chips
  display flex
  flex-wrap wrap
  gap ss-sm-7

.chip
  display inline-flex
  align-items center
  gap ss-xs-5
  padding ss-xs-3 ss-sm-10 ss-xs-3 ss-sm-7
  border 1px solid cs-outline
  border-radius 999px
  background none
  color cs-secondary
  font-size fs-md-14
  cursor pointer
  transition border-color .2s ease, color .2s ease

  &:hover
    border-color cs-dimmed
    color cs-primary

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset 2px

// The preset's background & text colours, split diagonally
.chip-swatch
  width 12px
  height 12px
  border-radius rs-circle

.group
  display flex
  flex-direction column
  gap ss-sm-10

  & + .group
    margin-top ss-xs-5

.subheading
  margin 0
  font-size fs-md-16
  font-weight 500
  color cs-secondary

.colors
  display grid
  grid-template-columns repeat(2, minmax(0, 1fr))
  gap ss-sm-10

  @media screen and (max-width 468px)
    grid-template-columns minmax(0, 1fr)

.color
  display flex
  align-items center
  gap ss-sm-10
  padding ss-sm-7 ss-md-12 ss-sm-7 ss-sm-7
  border 1px solid cs-outline
  border-radius rs-md-6
  cursor pointer
  transition border-color .2s ease

  &:hover
    border-color cs-dimmed

  &:has(.swatch:focus-visible)
    outline 2px solid cs-dimmed
    outline-offset 2px

.swatch
  flex-shrink 0
  width 28px
  height 28px
  padding 0
  border 1px solid cs-dimmed
  border-radius rs-circle
  background none
  appearance none
  cursor pointer
  outline none

  &::-webkit-color-swatch-wrapper
    padding 0

  &::-webkit-color-swatch
    border none
    border-radius rs-circle

  &::-moz-color-swatch
    border none
    border-radius rs-circle

.color-label
  flex-grow 1
  min-width 0
  color cs-primary
  font-size fs-md-15

.color-value
  font-family ui-monospace, SFMono-Regular, Menlo, Consolas, monospace
  font-size fs-md-14
  color cs-dimmed
</style>
