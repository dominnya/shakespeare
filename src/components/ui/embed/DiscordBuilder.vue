<script lang="ts" setup>
import {
  PhArrowDown,
  PhArrowUp,
  PhCursorClick,
  PhImage,
  PhMinus,
  PhPlus,
  PhSquareSplitHorizontal,
  PhTextAa,
  PhTrash,
} from "@phosphor-icons/vue/compact";

import type {
  DiscordBlock,
  DiscordBlockType,
  DiscordLayout,
} from "#shared/utils/discord";
import type { Component } from "vue";

const model = defineModel<DiscordLayout>({ required: true });

const blockTypes: { type: DiscordBlockType; icon: Component; hint: string }[] =
  [
    {
      type: "text",
      icon: PhTextAa,
      hint: "Markdown: # headings, **bold**, -# small",
    },
    {
      type: "section",
      icon: PhSquareSplitHorizontal,
      hint: "Text with the preview image or a button beside it",
    },
    {
      type: "media",
      icon: PhImage,
      hint: "The image or video itself, else its preview image",
    },
    { type: "separator", icon: PhMinus, hint: "Space, with or without a line" },
    { type: "buttons", icon: PhCursorClick, hint: "Up to five link buttons" },
  ];
const icons = Object.fromEntries(
  blockTypes.map(({ type, icon }) => [type, icon]),
) as Record<DiscordBlockType, Component>;

const full = computed(() => model.value.blocks.length >= DISCORD_LIMITS.blocks);

function add(type: DiscordBlockType) {
  if (!full.value) model.value.blocks.push(defaultDiscordBlock(type));
}

function move(index: number, step: number) {
  const blocks = model.value.blocks;
  const target = index + step;
  if (target < 0 || target >= blocks.length) return;
  [blocks[index], blocks[target]] = [
    blocks[target] as DiscordBlock,
    blocks[index] as DiscordBlock,
  ];
}

function remove(index: number) {
  model.value.blocks.splice(index, 1);
}

function addButton(block: Extract<DiscordBlock, { type: "buttons" }>) {
  if (block.buttons.length < DISCORD_LIMITS.buttons)
    block.buttons.push({ label: "Open", url: "{url}" });
}

// Formatted here: `}}` inside a template interpolation would end it early
const placeholders = [
  ...EMBED_PLACEHOLDERS,
  ...DISCORD_FIELD_PLACEHOLDERS,
  ...DISCORD_LINK_PLACEHOLDERS,
].map(placeholder => ({ ...placeholder, token: `{${placeholder.name}}` }));

/** The text field placeholders go into: the last one focused. */
let focused: {
  element: HTMLInputElement | HTMLTextAreaElement;
  target: Record<string, unknown>;
  key: string;
  limit: number;
} | null = null;

function track(event: FocusEvent, target: object, key: string, limit: number) {
  focused = {
    element: event.target as HTMLInputElement | HTMLTextAreaElement,
    target: target as Record<string, unknown>,
    key,
    limit,
  };
}

async function insert(token: string) {
  if (!focused || !focused.element.isConnected) return;
  const { element, target, key, limit } = focused;
  const value = String(target[key] ?? "");
  const start = element.selectionStart ?? value.length;
  const end = element.selectionEnd ?? value.length;
  target[key] = (value.slice(0, start) + token + value.slice(end)).slice(
    0,
    limit,
  );
  await nextTick();
  element.focus();
  element.setSelectionRange(start + token.length, start + token.length);
}
</script>
<template>
  <div class="builder">
    <div class="row">
      <div class="text">
        <span class="label">Custom Discord layout</span>
        <span class="hint">
          Discord shows these blocks instead of the card. Other apps keep the
          card.
        </span>
      </div>
      <UiSwitch v-model="model.enabled" aria-label="Custom Discord layout" />
    </div>

    <template v-if="model.enabled">
      <ol class="blocks">
        <li
          v-for="(block, index) in model.blocks"
          :key="index"
          class="block"
          :data-type="block.type"
        >
          <div class="block-header">
            <component :is="icons[block.type]" :size="16" class="block-icon" />
            <span class="block-label">{{
              DISCORD_BLOCK_LABELS[block.type]
            }}</span>
            <div class="block-actions">
              <button
                type="button"
                class="icon-button"
                :disabled="index === 0"
                aria-label="Move up"
                @click="move(index, -1)"
              >
                <PhArrowUp :size="16" />
              </button>
              <button
                type="button"
                class="icon-button"
                :disabled="index === model.blocks.length - 1"
                aria-label="Move down"
                @click="move(index, 1)"
              >
                <PhArrowDown :size="16" />
              </button>
              <button
                type="button"
                class="icon-button danger"
                aria-label="Remove block"
                @click="remove(index)"
              >
                <PhTrash :size="16" />
              </button>
            </div>
          </div>

          <textarea
            v-if="block.type === 'text' || block.type === 'section'"
            v-model="block.content"
            class="control"
            rows="3"
            :maxlength="DISCORD_LIMITS.content"
            :aria-label="`${DISCORD_BLOCK_LABELS[block.type]} content`"
            @focus="track($event, block, 'content', DISCORD_LIMITS.content)"
          />

          <div v-if="block.type === 'section'" class="options">
            <UiSegmented
              v-model="block.accessory"
              label="Beside the text"
              :options="[
                { label: 'Preview image', value: 'thumbnail' },
                { label: 'Button', value: 'button' },
              ]"
            />
            <div v-if="block.accessory === 'button'" class="button-row">
              <input
                v-model="block.button.label"
                class="control"
                placeholder="Label"
                aria-label="Button label"
                :maxlength="DISCORD_LIMITS.label"
                @focus="
                  track($event, block.button, 'label', DISCORD_LIMITS.label)
                "
              />
              <input
                v-model="block.button.url"
                class="control"
                placeholder="{url}"
                aria-label="Button link"
                :maxlength="DISCORD_LIMITS.url"
                @focus="track($event, block.button, 'url', DISCORD_LIMITS.url)"
              />
            </div>
          </div>

          <label v-else-if="block.type === 'media'" class="inline-option">
            <UiSwitch v-model="block.spoiler" aria-label="Spoiler" />
            Hide behind a spoiler
          </label>

          <div v-else-if="block.type === 'separator'" class="options">
            <label class="inline-option">
              <UiSwitch v-model="block.divider" aria-label="Show a line" />
              Show a line
            </label>
            <UiSegmented
              v-model="block.spacing"
              label="Spacing"
              :options="[
                { label: 'Small', value: 'small' },
                { label: 'Large', value: 'large' },
              ]"
            />
          </div>

          <div v-else-if="block.type === 'buttons'" class="options column">
            <div
              v-for="(button, buttonIndex) in block.buttons"
              :key="buttonIndex"
              class="button-row"
            >
              <input
                v-model="button.label"
                class="control"
                placeholder="Label"
                aria-label="Button label"
                :maxlength="DISCORD_LIMITS.label"
                @focus="track($event, button, 'label', DISCORD_LIMITS.label)"
              />
              <input
                v-model="button.url"
                class="control"
                placeholder="{url}"
                aria-label="Button link"
                :maxlength="DISCORD_LIMITS.url"
                @focus="track($event, button, 'url', DISCORD_LIMITS.url)"
              />
              <button
                type="button"
                class="icon-button danger"
                aria-label="Remove button"
                @click="block.buttons.splice(buttonIndex, 1)"
              >
                <PhTrash :size="16" />
              </button>
            </div>
            <button
              v-if="block.buttons.length < DISCORD_LIMITS.buttons"
              type="button"
              class="text-button"
              @click="addButton(block)"
            >
              <PhPlus :size="14" /> Add button
            </button>
          </div>
        </li>
      </ol>
      <p v-if="!model.blocks.length" class="empty">
        Add blocks below, an empty layout shows the regular card.
      </p>

      <div class="add">
        <span class="hint">Add</span>
        <div class="chips">
          <UiTooltip
            v-for="{ type, icon, hint } in blockTypes"
            :key="type"
            :label="hint"
          >
            <button
              type="button"
              class="chip"
              :disabled="full"
              :data-add="type"
              @click="add(type)"
            >
              <component :is="icon" :size="14" />
              {{ DISCORD_BLOCK_LABELS[type] }}
            </button>
          </UiTooltip>
        </div>
      </div>

      <div class="add">
        <span class="hint"
          >Placeholders · click to insert into the last field</span
        >
        <div class="chips">
          <UiTooltip
            v-for="placeholder in placeholders"
            :key="placeholder.name"
            :label="placeholder.description"
          >
            <button
              type="button"
              class="chip mono"
              @mousedown.prevent
              @click="insert(placeholder.token)"
            >
              {{ placeholder.token }}
            </button>
          </UiTooltip>
        </div>
      </div>
    </template>
  </div>
</template>
<style lang="stylus" scoped>
.builder
  display flex
  flex-direction column
  gap ss-md-15

.row
  display flex
  align-items center
  justify-content space-between
  gap ss-md-15

.text
  display flex
  flex-direction column
  gap ss-xxs-2

.label
  color cs-primary
  font-size fs-md-15

.hint
  color cs-dimmed
  font-size fs-md-14

.blocks
  display flex
  flex-direction column
  gap ss-sm-10
  margin 0
  padding 0
  list-style none

.block
  display flex
  flex-direction column
  gap ss-sm-10
  padding ss-sm-10 ss-md-12 ss-md-12
  border 1px solid cs-outline
  border-radius rs-md-6

.block-header
  display flex
  align-items center
  gap ss-xs-5

.block-icon
  color cs-dimmed

.block-label
  flex 1
  color cs-secondary
  font-size fs-md-14

.block-actions
  display flex
  gap ss-xxs-2

.icon-button
  display inline-flex
  align-items center
  justify-content center
  width 28px
  height 28px
  padding 0
  border none
  border-radius rs-sm-4
  background none
  color cs-dimmed
  cursor pointer
  transition color .2s ease, background-color .2s ease

  &:hover:not(:disabled)
    background-color cs-hover-background
    color cs-primary

  &.danger:hover:not(:disabled)
    color cs-danger

  &:disabled
    opacity .35
    cursor default

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset 1px

.control
  min-width 0
  padding ss-sm-7 ss-md-12
  border 1px solid cs-outline
  border-radius rs-md-6
  background-color transparent
  color cs-primary
  font-family inherit
  font-size fs-md-15
  outline none
  resize vertical
  transition border-color .2s ease

  &:focus
    border-color cs-dimmed

textarea.control
  font-family ui-monospace, SFMono-Regular, Menlo, Consolas, monospace
  font-size fs-md-14

.options
  display flex
  flex-wrap wrap
  align-items center
  gap ss-sm-10

  &.column
    flex-direction column
    align-items stretch

.button-row
  display grid
  grid-template-columns minmax(0, 1fr) minmax(0, 1.4fr) auto
  gap ss-xs-5
  align-items center
  flex 1 1 100%

  // Section buttons have no remove button
  &:not(:has(.icon-button))
    grid-template-columns minmax(0, 1fr) minmax(0, 1.4fr)

.inline-option
  display inline-flex
  align-items center
  gap ss-sm-7
  color cs-secondary
  font-size fs-md-14
  cursor pointer

.text-button
  display inline-flex
  align-items center
  gap ss-xs-3
  align-self flex-start
  padding 0
  border none
  background none
  color cs-dimmed
  font-size fs-md-14
  cursor pointer

  &:hover
    color cs-secondary
    text-decoration underline

.empty
  margin 0
  color cs-dimmed
  font-size fs-md-14

.add
  display flex
  flex-direction column
  gap ss-sm-7

.chips
  display flex
  flex-wrap wrap
  gap ss-sm-7

.chip
  display inline-flex
  align-items center
  gap ss-xs-5
  padding ss-xs-3 ss-sm-10
  border 1px solid cs-outline
  border-radius 999px
  background none
  color cs-secondary
  font-size fs-md-14
  cursor pointer
  transition border-color .2s ease, color .2s ease

  &:hover:not(:disabled)
    border-color cs-dimmed
    color cs-primary

  &:disabled
    opacity .4
    cursor default

  &.mono
    font-family ui-monospace, SFMono-Regular, Menlo, Consolas, monospace
</style>
