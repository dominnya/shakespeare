<script lang="ts" setup>
import {
  PhCalendarBlank,
  PhCaretLeft,
  PhCaretRight,
} from "@phosphor-icons/vue/compact";

const {
  id,
  min,
  max,
  placeholder = "Any date",
} = defineProps<{
  /** Lets a `<label for>` point at the trigger */
  id?: string;
  /** Earliest & latest days that can be picked, as `YYYY-MM-DD` */
  min?: string;
  max?: string;
  placeholder?: string;
}>();

/** The picked day as `YYYY-MM-DD` */
const model = defineModel<string | undefined>();

const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);
// Open state & closing on outside presses only: days move in two dimensions
const { open } = useDropdown(root, "[data-day]");
const panelId = useId();

const today = ref(dayOf(new Date()));
/** Day that takes keyboard focus, its month is the one shown */
const cursor = ref(today.value);

// In the browser's locale. The calendar only renders there, once opened,
// and the trigger has no value on the server.
const formats = {
  value: new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }),
  full: new Intl.DateTimeFormat(undefined, { dateStyle: "full" }),
  month: new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }),
  weekday: new Intl.DateTimeFormat(undefined, { weekday: "short" }),
  weekdayLong: new Intl.DateTimeFormat(undefined, { weekday: "long" }),
};
const format = (formatter: Intl.DateTimeFormat, day: string) =>
  formatter.format(startOfDay(day));

const firstDay = computed(() => firstDayOfWeek());
const weeks = computed(() => monthGrid(cursor.value, firstDay.value));
const weekdays = computed(() =>
  (weeks.value[0] ?? []).map(day => ({
    short: format(formats.weekday, day),
    long: format(formats.weekdayLong, day),
  })),
);
const monthLabel = computed(() => format(formats.month, cursor.value));
const label = computed(() =>
  model.value ? format(formats.value, model.value) : placeholder,
);

const disabled = (day: string) => (!!min && day < min) || (!!max && day > max);
const inMonth = (day: string) => day.slice(0, 7) === cursor.value.slice(0, 7);

const month = computed(() => startOfMonth(cursor.value));
const canGoBack = computed(() => !min || addDays(month.value, -1) >= min);
const canGoForward = computed(() => !max || addMonths(month.value, 1) <= max);

function focusCursor() {
  root.value
    ?.querySelector<HTMLElement>(`[data-day="${cursor.value}"]`)
    ?.focus();
}

/** Opens on the picked day, or today, with focus on it. */
async function show() {
  today.value = dayOf(new Date());
  cursor.value = clampDay(model.value ?? today.value, min, max);
  open.value = true;
  await nextTick();
  focusCursor();
}

function close(refocus = true) {
  open.value = false;
  if (refocus) trigger.value?.focus();
}

function choose(day: string | undefined) {
  if (day && disabled(day)) return;
  model.value = day;
  close();
}

function shiftMonth(months: number) {
  cursor.value = clampDay(addMonths(cursor.value, months), min, max);
}

const sinceWeekStart = (day: string) => (weekday(day) - firstDay.value + 7) % 7;

const moves: Record<string, (day: string, shift: boolean) => string> = {
  ArrowLeft: day => addDays(day, -1),
  ArrowRight: day => addDays(day, 1),
  ArrowUp: day => addDays(day, -7),
  ArrowDown: day => addDays(day, 7),
  Home: day => addDays(day, -sinceWeekStart(day)),
  End: day => addDays(day, 6 - sinceWeekStart(day)),
  // Shift moves by years, as in native pickers
  PageUp: (day, shift) => addMonths(day, shift ? -12 : -1),
  PageDown: (day, shift) => addMonths(day, shift ? 12 : 1),
};

async function onGridKeydown(event: KeyboardEvent) {
  const move = moves[event.key];
  if (!move) return;
  event.preventDefault();
  cursor.value = clampDay(move(cursor.value, event.shiftKey), min, max);
  await nextTick();
  focusCursor();
}

function onTriggerKeydown(event: KeyboardEvent) {
  // Enter & Space click the trigger
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    show();
  }
}

function onPanelKeydown(event: KeyboardEvent) {
  if (event.key !== "Escape") return;
  // Only this closes: dialogs around the picker close on Escape as well
  event.stopPropagation();
  close();
}

/** Tabbing away closes; presses elsewhere are handled by `useDropdown`. */
function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null;
  if (open.value && next && !root.value?.contains(next)) close(false);
}
</script>
<template>
  <div ref="root" class="date-picker" @focusout="onFocusOut">
    <button
      :id="id"
      ref="trigger"
      type="button"
      class="trigger"
      :class="{ active: open }"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click="open ? close(false) : show()"
      @keydown="onTriggerKeydown"
    >
      <span class="value" :class="{ placeholder: !model }">{{ label }}</span>
      <PhCalendarBlank :size="16" class="icon" />
    </button>
    <UiDropdownPanel
      :id="panelId"
      :open="open"
      align="end"
      role="dialog"
      aria-label="Calendar"
      @keydown="onPanelKeydown"
    >
      <div class="calendar">
        <div class="month">
          <button
            type="button"
            class="nav"
            aria-label="Previous month"
            :disabled="!canGoBack"
            @click="shiftMonth(-1)"
          >
            <PhCaretLeft :size="16" />
          </button>
          <span class="title" aria-live="polite">{{ monthLabel }}</span>
          <button
            type="button"
            class="nav"
            aria-label="Next month"
            :disabled="!canGoForward"
            @click="shiftMonth(1)"
          >
            <PhCaretRight :size="16" />
          </button>
        </div>
        <table role="grid" :aria-label="monthLabel" @keydown="onGridKeydown">
          <thead>
            <tr>
              <th
                v-for="weekdayName in weekdays"
                :key="weekdayName.long"
                scope="col"
                :abbr="weekdayName.long"
              >
                {{ weekdayName.short }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="week in weeks" :key="week[0]">
              <td
                v-for="day in week"
                :key="day"
                :aria-selected="day === model"
                :aria-disabled="disabled(day) || undefined"
              >
                <button
                  type="button"
                  class="day"
                  :class="{
                    outside: !inMonth(day),
                    today: day === today,
                    selected: day === model,
                  }"
                  :data-day="day"
                  :tabindex="day === cursor ? 0 : -1"
                  :aria-label="format(formats.full, day)"
                  :aria-current="day === today ? 'date' : undefined"
                  :aria-disabled="disabled(day) || undefined"
                  @click="choose(day)"
                >
                  {{ Number(day.slice(8)) }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <div class="actions">
          <button
            type="button"
            class="action"
            :disabled="!model"
            @click="choose(undefined)"
          >
            Clear
          </button>
          <button
            type="button"
            class="action"
            :disabled="disabled(today)"
            @click="choose(today)"
          >
            Today
          </button>
        </div>
      </div>
    </UiDropdownPanel>
  </div>
</template>
<style lang="stylus" scoped>
.date-picker
  position relative
  display inline-flex
  min-width 0

.trigger
  display flex
  align-items center
  justify-content space-between
  gap ss-sm-10
  width 100%
  padding ss-sm-10 ss-md-12 ss-sm-10 ss-md-15

  border 1px solid cs-outline
  border-radius rs-md-6
  background-color transparent
  color cs-primary
  font-size fs-md-16
  text-align left
  cursor pointer
  transition border-color .2s ease

  &:hover, &.active
    border-color cs-dimmed

  &:focus-visible
    outline none
    border-color cs-secondary

  .value
    overflow hidden
    text-overflow ellipsis
    white-space nowrap

    &.placeholder
      color cs-dimmed

  .icon
    flex-shrink 0
    color cs-dimmed

.calendar
  display flex
  flex-direction column
  gap ss-xs-5

.month
  display flex
  align-items center
  justify-content space-between

  .title
    font-size fs-md-15
    color cs-primary

.nav, .day, .action
  border none
  border-radius rs-md-6
  background none
  cursor pointer
  transition background-color .15s ease, color .15s ease

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset -2px

.nav
  display flex
  align-items center
  justify-content center
  width 32px
  height 32px
  color cs-dimmed

  &:not(:disabled):hover
    background-color cs-hover-background
    color cs-primary

  &:disabled
    opacity .3
    cursor default

table
  border-collapse collapse

th
  height 28px
  padding 0
  font-size fs-md-14
  font-weight normal
  color cs-dimmed

td
  padding 0

.day
  position relative
  display block
  width 36px
  height 32px
  font-size fs-md-14
  color cs-secondary

  &.outside
    color cs-dimmed

  // A dot rather than a ring, which would pass for keyboard focus
  &.today
    color cs-primary
    font-weight 700

    &::after
      content ""
      position absolute
      bottom 3px
      left 50%
      width 4px
      height 4px
      border-radius rs-circle
      background-color currentColor
      transform translateX(-50%)

  &:not([aria-disabled]):hover, &:focus-visible
    background-color cs-hover-background
    color cs-primary

  &.selected, &.selected:hover, &.selected:focus-visible
    background-color cs-secondary
    color cs-background

  &[aria-disabled]
    opacity .3
    cursor default

.actions
  display flex
  justify-content space-between
  padding-top ss-xs-5
  border-top 1px solid cs-outline

.action
  padding ss-xs-5 ss-sm-10
  font-size fs-md-14
  color cs-secondary

  &:not(:disabled):hover
    background-color cs-hover-background
    color cs-primary

  &:disabled
    opacity .4
    cursor default
</style>
