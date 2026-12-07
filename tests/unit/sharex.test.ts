import { describe, expect, test } from "bun:test";

import { DEFAULT_EMBED, embedToParams } from "../../src/shared/utils/embed";
import { escapeShareX, shareXConfig } from "../../src/shared/utils/sharex";

describe("escapeShareX", () => {
  test("escapes ShareX syntax characters", () => {
    expect(escapeShareX("{author}")).toBe("\\{author\\}");
    expect(escapeShareX("{type} · {size}")).toBe("\\{type\\} · \\{size\\}");
    expect(escapeShareX("C:\\path")).toBe("C:\\\\path");
  });

  test("leaves plain text alone", () => {
    expect(escapeShareX("Shared with Shakespeare")).toBe(
      "Shared with Shakespeare",
    );
  });
});

describe("shareXConfig", () => {
  const config = shareXConfig({
    origin: "https://share.example.com",
    apiKey: "key_123",
    params: { type: "classic", ...embedToParams(DEFAULT_EMBED) },
  });

  test("escapes link preview placeholders so ShareX sends them as text", () => {
    expect(config.Parameters.embed_author).toBe("\\{author\\}");
    expect(config.Parameters.embed_title).toBe("\\{type\\} · \\{size\\}");
    expect(config.Parameters.type).toBe("classic");
  });

  test("keeps ShareX's own response placeholder", () => {
    expect(config.URL).toBe("{response}");
  });

  test("points at the instance", () => {
    expect(config.Name).toBe("Shakespeare (share.example.com)");
    expect(config.RequestURL).toBe("https://share.example.com/api/files");
    expect(config.Headers.Authorization).toBe("key_123");
  });
});
