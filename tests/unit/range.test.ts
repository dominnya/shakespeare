import { describe, expect, test } from "bun:test";

import { parseRange } from "../../src/server/utils/range";

describe("parseRange", () => {
  test("bounded, open-ended and suffix ranges", () => {
    expect(parseRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange("bytes=90-", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
  });

  test("clamps the end to the file size", () => {
    expect(parseRange("bytes=50-1000", 100)).toEqual({ start: 50, end: 99 });
    expect(parseRange("bytes=-1000", 100)).toEqual({ start: 0, end: 99 });
  });

  test("rejects unsatisfiable or malformed ranges", () => {
    for (const header of [
      "bytes=100-",
      "bytes=20-10",
      "bytes=-",
      "bytes=-0",
      "items=0-1",
      "bytes=0-1,5-6",
    ])
      expect(parseRange(header, 100)).toBeNull();
  });
});
