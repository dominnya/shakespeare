<script lang="ts" setup>
import { PhCaretLeft, PhCaretRight } from "@phosphor-icons/vue/compact";

const { selected, min, max } = defineProps<{
  /** Highlighted day, the calendar opens on it, as `YYYY-MM-DD` */
  selected?: string;
  /** Earliest & latest days that can be picked */
  min?: string;
  max?: string;
}>();

const emit = defineEmits<(event: "pick", day: string) => void>();

const root = ref<HTMLElement | null>(null);
const today = dayOf(new Date());
/** Day that takes keyboard focus, its month is the one shown */
const cursor = ref(clampDay(selected ?? today, min, max));
watch(
  () => selected,
  day => day && (cursor.value = clampDay(day, min, max)),
);

// In the browser's locale: calendars only render there, in popups
const formats = {
  full: new Intl.DateTimeFormat(undefined, { dateStyle: "full" }),
  month: new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }),
  weekday: new Intl.DateTimeFormat(undefined, { weekday: "short" }),
  weekdayLong: new Intl.DateTimeFormat(undefined, { weekday: "long" }),
};
const format = (formatter: Intl.DateTimeFormat, day: string) =>
  formatter.format(startOfDay(day));

const firstDay = firstDayOfWeek();
const weeks = computed(() => monthGrid(cursor.value, firstDay));
const weekdays = computed(() =>
  (weeks.value[0] ?? []).map(day => ({
    short: format(formats.weekday, day),
    long: format(formats.weekdayLong, day),
  })),
);
const monthLabel = computed(() => format(formats.month, cursor.value));

const disabled = (day: string) => (!!min && day < min) || (!!max && day > max);
const inMonth = (day: string) => day.slice(0, 7) === cursor.value.slice(0, 7);

const month = computed(() => startOfMonth(cursor.value));
const canGoBack = computed(() => !min || addDays(month.value, -1) >= min);
const canGoForward = computed(() => !max || addMonths(month.value, 1) <= max);

/** Moves keyboard focus onto the cursor day. */
function focus() {
  root.value
    ?.querySelector<HTMLElement>(`[data-day="${cursor.value}"]`)
    ?.focus();
}
defineExpose({ focus });

function pick(day: string) {
  if (!disabled(day)) emit("pick", day);
}

function shiftMonth(months: number) {
  cursor.value = clampDay(addMonths(cursor.value, months), min, max);
}

const sinceWeekStart = (day: string) => (weekday(day) - firstDay + 7) % 7;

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

async function onKeydown(event: KeyboardEvent) {
  const move = moves[event.key];
  if (!move) return;
  event.preventDefault();
  cursor.value = clampDay(move(cursor.value, event.shiftKey), min, max);
  await nextTick();
  focus();
}
</script>
<template>
  <div ref="root" class="calendar">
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
    <table role="grid" :aria-label="monthLabel" @keydown="onKeydown">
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
            :aria-selected="day === selected"
            :aria-disabled="disabled(day) || undefined"
          >
            <button
              type="button"
              class="day"
              :class="{
                outside: !inMonth(day),
                today: day === today,
                selected: day === selected,
              }"
              :data-day="day"
              :tabindex="day === cursor ? 0 : -1"
              :aria-label="format(formats.full, day)"
              :aria-current="day === today ? 'date' : undefined"
              :aria-disabled="disabled(day) || undefined"
              @click="pick(day)"
            >
              {{ Number(day.slice(8)) }}
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
<style lang="stylus" scoped>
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

.nav, .day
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
</style>
