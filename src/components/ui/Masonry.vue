<script lang="ts" setup generic="T">
const {
  items,
  itemKey,
  estimate,
  columns = 2,
  gap = 10,
} = defineProps<{
  items: T[];
  itemKey: (item: T) => string | number;
  /**
   * Expected height relative to the column width (height / width), used
   * until the rendered item has been measured — also during SSR.
   */
  estimate: (item: T) => number;
  columns?: number;
  /** Gap between items in pixels */
  gap?: number;
}>();

type Key = string | number;

// Measured heights, relative to the column width like the estimates
const measured = reactive(new Map<Key, number>());
const keys = new WeakMap<Element, Key>();
const pending = new Set<Element>();
let observer: ResizeObserver | undefined;
const columnWidth = ref(0);

/**
 * Greedy masonry: every item goes into the currently shortest column, in
 * order, so later pages never reshuffle earlier items.
 */
const layout = computed(() => {
  const relativeGap = columnWidth.value ? gap / columnWidth.value : 0.03;
  const stacks = Array.from({ length: columns }, () => ({
    height: 0,
    items: [] as T[],
  }));

  for (const item of items) {
    const height = measured.get(itemKey(item)) ?? estimate(item);
    let shortest = stacks[0] as (typeof stacks)[number];
    for (const stack of stacks)
      if (stack.height < shortest.height - 1e-6) shortest = stack;
    shortest.items.push(item);
    shortest.height += height + relativeGap;
  }

  return stacks;
});

/**
 * Observes rendered cells. Detached cells (moved to another column or
 * removed) are dropped by the observer callback, so mount/unmount order of
 * Vue's ref calls doesn't matter.
 */
function track(key: Key, element: Element | null) {
  if (!element) return;
  keys.set(element, key);
  if (observer) observer.observe(element);
  else pending.add(element);
}

onMounted(() => {
  observer = new ResizeObserver(entries => {
    for (const entry of entries) {
      if (!entry.target.isConnected) {
        observer?.unobserve(entry.target);
        continue;
      }
      const key = keys.get(entry.target);
      const { width, height } = entry.contentRect;
      if (key === undefined || !width) continue;

      columnWidth.value = width;
      const relative = height / width;
      // Ignore sub-pixel jitter so layouts don't flip back and forth
      if (Math.abs((measured.get(key) ?? -1) - relative) * width > 2)
        measured.set(key, relative);
    }
  });
  for (const element of pending) observer.observe(element);
  pending.clear();
});

onBeforeUnmount(() => observer?.disconnect());
</script>
<template>
  <div class="masonry" :style="{ gap: `${gap}px` }">
    <div
      v-for="(stack, index) in layout"
      :key="index"
      class="column"
      :style="{ gap: `${gap}px` }"
    >
      <div
        v-for="item in stack.items"
        :key="itemKey(item)"
        :ref="element => track(itemKey(item), element as Element | null)"
        class="cell"
      >
        <slot :item="item" />
      </div>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
.masonry
  display flex
  align-items flex-start

.column
  display flex
  flex-direction column
  flex 1
  min-width 0
</style>
