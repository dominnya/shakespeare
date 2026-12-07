import { describe, expect, test } from "bun:test";

import {
  partCount,
  partLength,
  partSizeFor,
} from "../../src/server/utils/limits";
import { MemoryBudget } from "../../src/server/utils/memory";

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;

describe("upload parts", () => {
  test("16 MiB parts, larger once a file would need over 10,000", () => {
    expect(partSizeFor(1)).toBe(16 * MiB);
    expect(partSizeFor(20 * GiB)).toBe(16 * MiB);
    expect(partSizeFor(200 * GiB)).toBe(21 * MiB);
    expect(partCount(200 * GiB, partSizeFor(200 * GiB))).toBeLessThanOrEqual(
      10_000,
    );
  });

  test("the last part holds the rest", () => {
    const size = 40 * MiB + 5;
    expect(partCount(size, 16 * MiB)).toBe(3);
    expect(partLength(size, 16 * MiB, 1)).toBe(16 * MiB);
    expect(partLength(size, 16 * MiB, 3)).toBe(8 * MiB + 5);
  });

  test("exact multiples have no empty part", () => {
    expect(partCount(32 * MiB, 16 * MiB)).toBe(2);
    expect(partLength(32 * MiB, 16 * MiB, 2)).toBe(16 * MiB);
  });

  test("part numbers outside the file are refused", () => {
    expect(partLength(10, 16 * MiB, 0)).toBeNull();
    expect(partLength(10, 16 * MiB, 2)).toBeNull();
    expect(partLength(10, 16 * MiB, 1.5)).toBeNull();
  });
});

describe("MemoryBudget", () => {
  test("grants what fits and queues the rest in order", async () => {
    const budget = new MemoryBudget(100);
    const first = await budget.reserve(60);
    const order: string[] = [];
    const second = budget.reserve(60).then(release => {
      order.push("second");
      return release;
    });
    const third = budget.reserve(30).then(release => {
      order.push("third");
      return release;
    });

    await Bun.sleep(5);
    // The third would fit, but waits its turn behind the second
    expect(order).toEqual([]);

    first();
    (await second)();
    (await third)();
    expect(order).toEqual(["second", "third"]);
    expect(budget.inUse).toBe(0);
  });

  test("releasing twice gives back only once", async () => {
    const budget = new MemoryBudget(100);
    const release = await budget.reserve(40);
    release();
    release();
    expect(budget.inUse).toBe(0);
  });

  test("requests larger than the budget run alone", async () => {
    const budget = new MemoryBudget(100);
    const release = await budget.reserve(500);
    expect(budget.inUse).toBe(100);
    release();
  });

  test("a waiter can give up", async () => {
    const budget = new MemoryBudget(100);
    const held = await budget.reserve(100);
    const controller = new AbortController();
    const waiting = budget.reserve(50, controller.signal);
    controller.abort(new Error("gave up"));
    expect(waiting).rejects.toThrow("gave up");
    held();
    expect(budget.inUse).toBe(0);
  });
});
