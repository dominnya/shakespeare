<script lang="ts" setup>
import {
  CategoryScale,
  Chart as ChartJS,
  type ChartOptions,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { Line } from "vue-chartjs";

ChartJS.register(
  Tooltip,
  LineElement,
  CategoryScale,
  LinearScale,
  PointElement,
);

const { username } = defineProps<{
  username: string;
}>();

const weekDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Local calendar date as `YYYY-MM-DD`. */
function toDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

// The current week in the viewer's time zone, starting on Monday
const monday = new Date();
monday.setHours(0, 0, 0, 0);
monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));

const days = Array.from({ length: 7 }, (_, index) => {
  const day = new Date(monday);
  day.setDate(monday.getDate() + index);
  return day;
});
const nextMonday = new Date(monday);
nextMonday.setDate(monday.getDate() + 7);

// Time zones differ between server and browser, so this runs client-side
const { data, status } = useFetch<ViewsResponse>("/api/views", {
  query: computed(() => ({
    username,
    from: monday.toISOString(),
    to: nextMonday.toISOString(),
    tz: import.meta.client
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : "UTC",
  })),
  server: false,
});

const counts = computed(() => {
  const byDate = new Map(data.value?.days.map(day => [day.date, day.views]));
  return days.map(day => byDate.get(toDateKey(day)) ?? 0);
});

// The canvas can't read CSS variables, so it's drawn with the palette itself
const { palette } = useTheme();

const chartData = computed(() => ({
  labels: weekDays,
  datasets: [
    {
      label: "Views",
      data: counts.value,
      borderColor: palette.value.secondary,
      pointRadius: 0,
      pointHoverRadius: 4,
      pointHoverBackgroundColor: palette.value.primary,
      tension: 0.3,
    },
  ],
}));

const options = computed<ChartOptions<"line">>(() => ({
  responsive: true,
  maintainAspectRatio: false,
  layout: { autoPadding: false },
  interaction: { mode: "index", intersect: false },
  plugins: {
    tooltip: {
      backgroundColor: palette.value.overlay,
      titleColor: palette.value.primary,
      bodyColor: palette.value.secondary,
      displayColors: false,
      padding: 10,
    },
  },
  scales: {
    x: {
      // Ticks add a useless gap, the labels are rendered below instead
      ticks: { display: false },
      grid: {
        color: context =>
          context.index === 0 || context.index === weekDays.length - 1
            ? "transparent"
            : palette.value.outline,
        drawTicks: false,
      },
      border: { display: false },
    },
    y: {
      beginAtZero: true,
      suggestedMax: 4,
      ticks: { maxTicksLimit: 6, display: false, precision: 0 },
      grid: {
        color: context =>
          context.index === (context.chart.scales.y?.ticks.length ?? 0) - 1
            ? "transparent"
            : palette.value.outline,
        drawTicks: false,
      },
      border: { display: false },
    },
  },
}));
</script>
<template>
  <section class="chart" aria-label="Views this week">
    <div class="summary">
      <span class="label">Views this week</span>
      <span class="total">{{
        status === "success" ? (data?.total ?? 0) : "–"
      }}</span>
    </div>
    <div class="chart-parent">
      <ClientOnly>
        <Line :data="chartData" :options="options" />
      </ClientOnly>
    </div>
    <div id="week-days">
      <span v-for="day in weekDays" :key="day">{{ day }}</span>
    </div>
  </section>
</template>
<style lang="stylus" scoped>
.chart
  padding ss-lg-20 0 ss-md-12
  border-bottom 1px solid cs-outline

.summary
  display flex
  justify-content space-between
  align-items baseline
  padding 0 ss-xl-25 ss-md-12

  .label
    font-size fs-md-15
    color cs-secondary

  .total
    font-size fs-lg-20
    color cs-primary

// Chart.js is dependent on parent element for responsiveness
.chart-parent
  position relative
  width 100%
  aspect-ratio 2.5

#week-days
  display flex
  justify-content space-between

  margin-top ss-sm-7
  margin-left ss-sm-7
  margin-right ss-sm-7

  font-size fs-sm-10
  color cs-secondary
</style>
