/**
 * Searches as text, the way Discord writes them:
 * `from: anna has: image after: 2026-12-01 holiday`.
 * Filters are `key: value` pairs anywhere in it, the rest is the name searched for.
 */
import { dayOf, startOfDay } from "./calendar";

import type { MediaKind, SearchQuery } from "#shared/types/api";

/** `has:` values, named as on Discord, and the kinds they search for */
export const HAS_VALUES = {
  image: "image",
  video: "video",
  audio: "audio",
  text: "text",
  file: "other",
} as const satisfies Record<string, MediaKind>;

export type HasValue = keyof typeof HAS_VALUES;

const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && dayOf(startOfDay(value)) === value;

const validators = {
  from: (value: string) => /^[\w.-]+$/.test(value),
  has: (value: string) => value in HAS_VALUES,
  before: isDay,
  after: isDay,
  during: isDay,
};

export type FilterKey = keyof typeof validators;

export interface SearchFilter {
  key: FilterKey;
  value: string;
}

export interface Search {
  filters: SearchFilter[];
  text: string;
}

export const isFilterKey = (key: string): key is FilterKey =>
  Object.hasOwn(validators, key);

export const isDateKey = (key: FilterKey) =>
  key === "before" || key === "after" || key === "during";

/** A filter from typed text, if it's a complete one. */
export function toFilter(key: string, value: string): SearchFilter | undefined {
  key = key.toLowerCase();
  value = value.toLowerCase().replace(/^@/, "");
  return isFilterKey(key) && validators[key](value)
    ? { key, value }
    : undefined;
}

/** `from:` & `has:` can repeat, any of their values matches, as on Discord */
const repeatable = new Set<FilterKey>(["from", "has"]);

/** Adds a filter: a date replaces the one before, the others add up. */
export function withFilter(filters: SearchFilter[], filter: SearchFilter) {
  const replaced = (other: SearchFilter) =>
    other.key === filter.key &&
    (!repeatable.has(filter.key) || other.value === filter.value);
  return [...filters.filter(other => !replaced(other)), filter];
}

/** Matches `key: value` tokens; the value may still be missing while typed. */
export const FILTER_TOKEN = /(?:^|\s)(\w+):\s*(\S*)/g;

/** Splits a search into filters and text. Incomplete filters are left out. */
export function parseSearch(input: string): Search {
  let filters: SearchFilter[] = [];
  const text = input.replace(FILTER_TOKEN, (token, key: string, value) => {
    if (!isFilterKey(key.toLowerCase())) return token;
    const filter = toFilter(key, value);
    if (filter) filters = withFilter(filters, filter);
    return " ";
  });
  return { filters, text: text.replace(/\s+/g, " ").trim() };
}

export function formatSearch({ filters, text }: Search): string {
  return [...filters.map(({ key, value }) => `${key}: ${value}`), text]
    .filter(Boolean)
    .join(" ");
}

/**
 * `GET /api/search` parameters. Repeated `from:` & `has:` match any of
 * them. Days count in the viewer's time zone and, as on Discord, `before:`
 * & `after:` leave the day itself out.
 */
export function searchParams({ filters, text }: Search): SearchQuery {
  const values = (key: FilterKey) =>
    filters.flatMap(filter => (filter.key === key ? [filter.value] : []));
  const [before, after, during] = (["before", "after", "during"] as const).map(
    key => values(key)[0],
  );
  const kinds = values("has").map(value => HAS_VALUES[value as HasValue]);
  const usernames = values("from");
  const bound = (days: (Date | false | undefined)[], pick: typeof Math.max) => {
    const times = days.flatMap(day => (day ? [day.getTime()] : []));
    return times.length ? new Date(pick(...times)).toISOString() : undefined;
  };

  return {
    filename: text || undefined,
    kind: kinds.length ? kinds : undefined,
    username: usernames.length ? usernames : undefined,
    from: bound(
      [!!after && startOfDay(after, 1), !!during && startOfDay(during)],
      Math.max,
    ),
    to: bound(
      [!!before && startOfDay(before), !!during && startOfDay(during, 1)],
      Math.min,
    ),
  };
}
