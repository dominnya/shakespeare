<script lang="ts" setup>
import {
  PhCalendarBlank,
  PhClockCounterClockwise,
  PhFile,
  PhFilmStrip,
  PhImage,
  PhMagnifyingGlass,
  PhMusicNotes,
  PhShapes,
  PhTextT,
  PhTrash,
  PhUser,
  PhX,
} from "@phosphor-icons/vue/compact";

import type { Component } from "vue";
import type { FilterKey, HasValue, Search, SearchFilter } from "~/utils/search";

/** The search as text, e.g. `has: image after: 2026-12-01 holiday` */
const model = defineModel<string>({ default: "" });

interface Option {
  id: string;
  title: string;
  hint?: string;
  icon?: Component;
  user?: Person;
  /** History entries show their filters as chips */
  entry?: Search;
  pick: () => void;
}

interface Person {
  username: string;
  name: string;
  image: string | null;
}

const filterTypes: {
  key: FilterKey;
  title: string;
  hint: string;
  icon: Component;
}[] = [
  {
    key: "from",
    title: "From a specific user",
    hint: "from: user",
    icon: PhUser,
  },
  {
    key: "has",
    title: "Of a specific type",
    hint: "has: image, video, audio, text or file",
    icon: PhShapes,
  },
  {
    key: "before",
    title: "Before a date",
    hint: "before: date",
    icon: PhCalendarBlank,
  },
  {
    key: "after",
    title: "After a date",
    hint: "after: date",
    icon: PhCalendarBlank,
  },
  {
    key: "during",
    title: "On a date",
    hint: "during: date",
    icon: PhCalendarBlank,
  },
];

const types: { value: HasValue; title: string; icon: Component }[] = [
  { value: "image", title: "Images", icon: PhImage },
  { value: "video", title: "Videos", icon: PhFilmStrip },
  { value: "audio", title: "Audio", icon: PhMusicNotes },
  { value: "text", title: "Text", icon: PhTextT },
  { value: "file", title: "Other files", icon: PhFile },
];

const { isAdmin } = useSession();
const { history, remember, clear: clearHistory } = useSearchHistory();

const root = ref<HTMLElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const calendar = ref<{ focus: () => void } | null>(null);
const listId = useId();
const open = ref(false);
const today = dayOf(new Date());

// Finished filters show as chips, the input holds the rest
const chips = ref(parseSearch(model.value).filters);
const text = ref(parseSearch(model.value).text);

/** What's searched for: the chips, and filters completed in the text */
const search = computed<Search>(() => {
  const typed = parseSearch(text.value);
  return {
    filters: typed.filters.reduce(withFilter, chips.value),
    text: typed.text,
  };
});

// Results follow the typing, a moment after the last key
let timer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => formatSearch(search.value),
  value => {
    clearTimeout(timer);
    timer = setTimeout(() => (model.value = value), 300);
  },
);
onBeforeUnmount(() => clearTimeout(timer));

/** Searches right away, tidies typed filters into chips & remembers it. */
function commit() {
  clearTimeout(timer);
  chips.value = search.value.filters;
  text.value = search.value.text;
  // Not read back from the model: it only updates once the page re-renders
  const value = formatSearch(search.value);
  model.value = value;
  remember(value);
}

/** The filter being typed at the end, as in `has: ima` */
const pending = computed(() => {
  const match = /(?:^|\s)(\w+):\s*(\S*)$/.exec(text.value);
  const key = match?.[1]?.toLowerCase() ?? "";
  if (!match || !isFilterKey(key)) return undefined;
  return { key, partial: match[2]!.toLowerCase(), at: match.index };
});
const dateKey = computed(() =>
  pending.value && isDateKey(pending.value.key) ? pending.value.key : undefined,
);

/** Turns the typed filter starting at `at` into a chip. */
function addFilter(
  filter: SearchFilter,
  at = pending.value?.at ?? text.value.length,
) {
  chips.value = withFilter(chips.value, filter);
  const rest = text.value.slice(0, at).trim();
  text.value = rest && `${rest} `;
  input.value?.focus();
}

// Typed filters turn into chips once a space follows them
function onInput() {
  open.value = true;
  const match = /(?:^|\s)(\w+):\s*(\S+)\s$/.exec(text.value);
  const filter = match && toFilter(match[1]!, match[2]!);
  if (filter) addFilter(filter, match.index);
}

// Users to suggest for `from:`, loaded the first time it's typed
const people = ref<Person[]>();
watch(
  () => pending.value?.key === "from" && isAdmin.value && !people.value,
  async needed => {
    if (!needed) return;
    const { data } = await useAuthClient().admin.listUsers({
      query: { limit: 200 },
    });
    const users = (data?.users ?? []) as {
      username?: string | null;
      name: string;
      image?: string | null;
    }[];
    people.value = users.flatMap(({ username, name, image }) =>
      username
        ? [{ username, name: name || username, image: image ?? null }]
        : [],
    );
  },
);

const sections = computed(() => {
  const typing = pending.value;
  const option = (id: string, rest: Omit<Option, "id">) => ({
    id: `${listId}-${id}`,
    ...rest,
  });
  // Repeating a filter adds another value, so chosen ones aren't offered
  const unchosen = (key: FilterKey, value: string) =>
    !search.value.filters.some(
      filter => filter.key === key && filter.value === value,
    );

  if (typing?.key === "has")
    return [
      {
        title: "Types",
        options: types
          .filter(
            type =>
              type.value.startsWith(typing.partial) &&
              unchosen("has", type.value),
          )
          .map(type =>
            option(`has-${type.value}`, {
              ...type,
              hint: `has: ${type.value}`,
              pick: () => addFilter({ key: "has", value: type.value }),
            }),
          ),
      },
    ];

  if (typing?.key === "from")
    return [
      {
        title: "Users",
        options: (people.value ?? [])
          .filter(
            person =>
              (person.username.startsWith(typing.partial) ||
                person.name.toLowerCase().includes(typing.partial)) &&
              unchosen("from", person.username),
          )
          // An exact username goes first, so Enter takes it
          .sort(
            (a, b) =>
              Number(b.username === typing.partial) -
              Number(a.username === typing.partial),
          )
          .slice(0, 8)
          .map(person =>
            option(`from-${person.username}`, {
              title: person.name,
              hint: `@${person.username}`,
              user: person,
              pick: () => addFilter({ key: "from", value: person.username }),
            }),
          ),
      },
    ];

  // Dates are picked on a calendar instead
  if (typing) return [];

  const word = /\S*$/.exec(text.value)![0].toLowerCase();
  return [
    {
      title: "Filters",
      options: filterTypes
        // Members only ever see their own uploads
        .filter(type => type.key !== "from" || isAdmin.value)
        .filter(type => type.key.startsWith(word))
        .map(type =>
          option(`key-${type.key}`, {
            ...type,
            pick: () => {
              text.value = text.value.replace(/\S*$/, `${type.key}: `);
              input.value?.focus();
            },
          }),
        ),
    },
    {
      title: "History",
      clearable: true,
      options: text.value.trim()
        ? []
        : history.value.slice(0, 5).map((entry, index) =>
            option(`history-${index}`, {
              title: entry,
              icon: PhClockCounterClockwise,
              entry: parseSearch(entry),
              pick: () => {
                chips.value = parseSearch(entry).filters;
                text.value = parseSearch(entry).text;
                commit();
                open.value = false;
              },
            }),
          ),
    },
  ].filter(section => section.options.length);
});

const options = computed(() => sections.value.flatMap(s => s.options));
const active = ref(-1);
// Values being typed preselect the first match, so Enter takes it
watch(options, list => (active.value = pending.value && list.length ? 0 : -1));
const activeId = computed(() => options.value[active.value]?.id);

const showPanel = computed(
  () => open.value && (!!dateKey.value || options.value.length > 0),
);

function onKeydown(event: KeyboardEvent) {
  const count = options.value.length;

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    if (!showPanel.value) return;
    event.preventDefault();
    if (dateKey.value) return calendar.value?.focus();
    const step = event.key === "ArrowDown" ? 1 : -1;
    active.value =
      active.value < 0 && step < 0 ? count - 1 : (active.value + step) % count;
    document.getElementById(activeId.value ?? "")?.scrollIntoView({
      block: "nearest",
    });
  } else if (event.key === "Enter") {
    event.preventDefault();
    const option = showPanel.value ? options.value[active.value] : undefined;
    if (option) return option.pick();
    commit();
    open.value = false;
  } else if (event.key === "Backspace" && !text.value && chips.value.length) {
    chips.value = chips.value.slice(0, -1);
  }
}

// From the calendar back to the text, from the text out of the dropdown
function onEscape(event: KeyboardEvent) {
  if (event.target === input.value) open.value = false;
  else input.value?.focus();
}

function onFocusOut(event: FocusEvent) {
  if (root.value?.contains(event.relatedTarget as Node | null)) return;
  open.value = false;
  commit();
}

function focusInput() {
  open.value = true;
  input.value?.focus();
}

function removeChip(removed: SearchFilter) {
  chips.value = chips.value.filter(chip => chip !== removed);
  focusInput();
}

function clear() {
  chips.value = [];
  text.value = "";
  commit();
  focusInput();
}
</script>
<template>
  <div ref="root" class="search" @focusout="onFocusOut" @keydown.esc="onEscape">
    <div class="field" @click="focusInput">
      <PhMagnifyingGlass :size="18" class="icon" />
      <UiSearchChip
        v-for="chip in chips"
        :key="`${chip.key}:${chip.value}`"
        :filter="chip"
        removable
        @remove="removeChip(chip)"
      />
      <input
        ref="input"
        v-model="text"
        class="input"
        role="combobox"
        aria-label="Search uploads"
        aria-autocomplete="list"
        :aria-expanded="showPanel"
        :aria-controls="listId"
        :aria-activedescendant="activeId"
        :placeholder="
          chips.length ? undefined : 'Search uploads or add filters'
        "
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="search"
        @input="onInput"
        @focus="open = true"
        @keydown="onKeydown"
      />
      <button
        v-if="chips.length || text"
        type="button"
        class="clear"
        aria-label="Clear the search"
        @click.stop="clear"
      >
        <PhX :size="16" />
      </button>
    </div>

    <!-- Presses inside keep focus in the input -->
    <UiDropdownPanel :open="showPanel" @mousedown.prevent>
      <div v-if="dateKey" class="dates">
        <span class="heading">
          {{ filterTypes.find(type => type.key === dateKey)?.title }}
        </span>
        <UiCalendar
          ref="calendar"
          :selected="toFilter(dateKey, pending?.partial ?? '')?.value"
          :max="today"
          @pick="day => addFilter({ key: dateKey!, value: day })"
        />
        <span class="hint">or type it like {{ today }}</span>
      </div>
      <div v-else :id="listId" role="listbox" aria-label="Suggestions">
        <template v-for="section in sections" :key="section.title">
          <div class="heading" role="presentation">
            {{ section.title }}
            <button
              v-if="'clearable' in section"
              type="button"
              class="trash"
              tabindex="-1"
              aria-label="Clear the search history"
              @click="clearHistory"
            >
              <PhTrash :size="16" />
            </button>
          </div>
          <div
            v-for="option in section.options"
            :id="option.id"
            :key="option.id"
            role="option"
            class="option"
            :aria-selected="option.id === activeId"
            @pointermove="active = options.indexOf(option)"
            @click="option.pick()"
          >
            <UiAvatar
              v-if="option.user"
              :src="option.user.image"
              :nickname="option.user.name"
              :size="24"
            />
            <component
              :is="option.icon"
              v-else
              :size="20"
              class="option-icon"
            />
            <span v-if="option.entry" class="entry">
              <UiSearchChip
                v-for="filter in option.entry.filters"
                :key="`${filter.key}:${filter.value}`"
                :filter="filter"
              />
              {{ option.entry.text }}
            </span>
            <span v-else class="text">
              <span class="title">{{ option.title }}</span>
              <span v-if="option.hint" class="hint">{{ option.hint }}</span>
            </span>
          </div>
        </template>
      </div>
    </UiDropdownPanel>
  </div>
</template>
<style lang="stylus" scoped>
.search
  position relative

  // Filters & history together are taller than other dropdowns
  :deep([data-dropdown-panel])
    max-height min(480px, 70vh)

.field
  display flex
  flex-wrap wrap
  align-items center
  gap ss-xs-5
  min-height 44px
  padding ss-xs-5 ss-sm-7 ss-xs-5 ss-md-12
  border 1px solid cs-outline
  border-radius rs-md-6
  cursor text
  transition border-color .2s ease

  &:focus-within
    border-color cs-dimmed

.icon
  flex-shrink 0
  margin-right ss-xxs-2
  color cs-dimmed

.input
  flex 1
  min-width 120px
  padding ss-xs-5 0
  border none
  background none
  outline none
  font-size fs-md-16
  color cs-primary

  &::placeholder
    color cs-dimmed

.clear, .trash
  display flex
  align-items center
  justify-content center
  padding ss-xs-3
  border none
  border-radius rs-sm-4
  background none
  color cs-dimmed
  cursor pointer
  transition color .2s ease, background-color .2s ease

  &:hover, &:focus-visible
    background-color cs-hover-background
    color cs-primary
    outline none

.heading
  display flex
  align-items center
  justify-content space-between
  padding ss-sm-7 ss-sm-10 ss-xs-3
  font-size fs-md-14
  font-weight 600
  color cs-dimmed

.option
  display flex
  align-items center
  gap ss-md-12
  padding ss-sm-7 ss-sm-10
  border-radius rs-md-6
  cursor pointer

  &[aria-selected=true]
    background-color cs-hover-background

  .option-icon
    flex-shrink 0
    color cs-dimmed

  .text
    display flex
    flex-direction column
    min-width 0

  .title
    font-size fs-md-15
    color cs-primary

  .hint
    font-size fs-md-14
    color cs-dimmed

  .entry
    display flex
    flex-wrap wrap
    align-items center
    gap ss-xs-5
    color cs-secondary

.dates
  display flex
  flex-direction column
  align-items center
  gap ss-xs-5
  padding-bottom ss-xs-5

  .heading
    align-self stretch

  .hint
    font-size fs-md-14
    color cs-dimmed
</style>
