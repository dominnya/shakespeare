import { describe, expect, test } from "bun:test";

import { startOfDay } from "../../src/utils/calendar";
import {
  formatSearch,
  parseSearch,
  searchParams,
  toFilter,
  withFilter,
} from "../../src/utils/search";

describe("search text", () => {
  test("filters come out of the text, wherever they are", () => {
    expect(parseSearch("holiday from: Anna has:image  beach")).toEqual({
      filters: [
        { key: "from", value: "anna" },
        { key: "has", value: "image" },
      ],
      text: "holiday beach",
    });
  });

  test("only complete filters count", () => {
    expect(parseSearch("has: picture before: 2026-02-31 after:")).toEqual({
      filters: [],
      text: "",
    });
  });

  test("from: & has: add up, a later date replaces the one before", () => {
    expect(
      parseSearch(
        "has: image has: video has: image before: 2026-12-01 before: 2026-12-05",
      ).filters,
    ).toEqual([
      { key: "has", value: "video" },
      { key: "has", value: "image" },
      { key: "before", value: "2026-12-05" },
    ]);
  });

  test("other colons stay in the text", () => {
    expect(parseSearch("meeting 10:30 note:a").text).toBe(
      "meeting 10:30 note:a",
    );
  });

  test("filters & text format back the way they're parsed", () => {
    const search = "from: anna has: file during: 2026-12-21 notes";
    expect(formatSearch(parseSearch(search))).toBe(search);
    expect(formatSearch({ filters: [], text: "" })).toBe("");
  });

  test("typed filters are validated & normalised", () => {
    expect(toFilter("FROM", "@Anna")).toEqual({ key: "from", value: "anna" });
    expect(toFilter("has", "file")).toEqual({ key: "has", value: "file" });
    expect(toFilter("has", "files")).toBeUndefined();
    expect(toFilter("in", "general")).toBeUndefined();
    expect(
      withFilter([{ key: "has", value: "image" }], toFilter("has", "audio")!),
    ).toEqual([
      { key: "has", value: "image" },
      { key: "has", value: "audio" },
    ]);
    expect(
      withFilter([{ key: "after", value: "2026-12-01" }], {
        key: "after",
        value: "2026-12-02",
      }),
    ).toEqual([{ key: "after", value: "2026-12-02" }]);
  });
});

describe("search parameters", () => {
  const iso = (day: string, offset = 0) =>
    startOfDay(day, offset).toISOString();

  test("text, type & user map onto the API", () => {
    expect(searchParams(parseSearch("from: anna has: file cat"))).toEqual({
      filename: "cat",
      kind: ["other"],
      username: ["anna"],
      from: undefined,
      to: undefined,
    });
  });

  test("repeated filters search for any of their values", () => {
    expect(
      searchParams(parseSearch("from: anna from: bob has: image has: video")),
    ).toMatchObject({ kind: ["image", "video"], username: ["anna", "bob"] });
  });

  test("before & after leave their day out, during is that day", () => {
    expect(searchParams(parseSearch("after: 2026-12-01"))).toMatchObject({
      from: iso("2026-12-01", 1),
      to: undefined,
    });
    expect(searchParams(parseSearch("before: 2026-12-01"))).toMatchObject({
      from: undefined,
      to: iso("2026-12-01"),
    });
    expect(searchParams(parseSearch("during: 2026-12-01"))).toMatchObject({
      from: iso("2026-12-01"),
      to: iso("2026-12-01", 1),
    });
  });

  test("date filters narrow each other down", () => {
    expect(
      searchParams(parseSearch("after: 2026-11-01 during: 2026-12-01")),
    ).toMatchObject({ from: iso("2026-12-01"), to: iso("2026-12-01", 1) });
  });
});
