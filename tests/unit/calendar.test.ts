import { describe, expect, test } from "bun:test";

import {
  addDays,
  addMonths,
  clampDay,
  dayOf,
  firstDayOfWeek,
  monthGrid,
  startOfDay,
  startOfMonth,
  weekday,
} from "../../src/utils/calendar";

describe("calendar days", () => {
  test("days and local midnights convert both ways", () => {
    const start = startOfDay("2026-03-29");
    expect([start.getHours(), start.getMinutes()]).toEqual([0, 0]);
    expect(dayOf(start)).toBe("2026-03-29");
    expect(dayOf(startOfDay("2026-12-31", 1))).toBe("2027-01-01");
  });

  test("days move across months and years", () => {
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  });

  test("months clamp to shorter months", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-05-31", -12)).toBe("2025-05-31");
  });

  test("days are kept within bounds", () => {
    expect(clampDay("2026-12-25", undefined, "2026-12-21")).toBe("2026-12-21");
    expect(clampDay("2026-11-01", "2026-12-01")).toBe("2026-12-01");
    expect(clampDay("2026-12-10", "2026-12-01", "2026-12-21")).toBe(
      "2026-12-10",
    );
  });
});

describe("month grid", () => {
  test("six full weeks starting on the given weekday", () => {
    // December 2026 starts on a Tuesday
    const monday = monthGrid("2026-12-21", 1);
    expect(monday).toHaveLength(6);
    expect(monday.every(week => week.length === 7)).toBe(true);
    expect(monday[0]?.[0]).toBe("2026-11-30");
    expect(monday[0]?.[1]).toBe(startOfMonth("2026-12-21"));
    const days = monday.flat();
    expect(
      days.every(
        (day, index) => !index || day === addDays(days[index - 1]!, 1),
      ),
    ).toBe(true);
    expect(monday.map(week => weekday(week[0]!))).toEqual(
      Array.from({ length: 6 }, () => 1),
    );

    const sunday = monthGrid("2026-12-01", 0);
    expect(sunday[0]?.[0]).toBe("2026-11-29");
    expect(sunday[5]?.[6]).toBe("2027-01-09");
  });

  test("a month starting on the first weekday leads with it", () => {
    // June 2026 starts on a Monday
    expect(monthGrid("2026-06-10", 1)[0]?.[0]).toBe("2026-06-01");
  });
});

describe("first day of the week", () => {
  test("follows the locale where the runtime knows it", () => {
    const us = firstDayOfWeek("en-US");
    const poland = firstDayOfWeek("pl-PL");
    expect(poland).toBe(1);
    // Runtimes without week data fall back to Monday
    expect([0, 1]).toContain(us);
  });
});
