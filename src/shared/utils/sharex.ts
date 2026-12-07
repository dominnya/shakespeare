/**
 * Builds a ShareX custom uploader config (.sxcu) for an instance.
 * https://getsharex.com/docs/custom-uploader
 */
export function shareXConfig({
  origin,
  apiKey,
  params,
}: {
  /** Instance origin, e.g. https://share.example.com */
  origin: string;
  apiKey: string;
  /** Upload query parameters: link style and link preview settings */
  params: Record<string, string>;
}) {
  return {
    Version: "17.0.0",
    Name: `Shakespeare (${new URL(origin).host})`,
    DestinationType: "ImageUploader, TextUploader, FileUploader",
    RequestMethod: "POST",
    RequestURL: `${origin}/api/files`,
    Parameters: Object.fromEntries(
      Object.entries(params).map(([key, value]) => [key, escapeShareX(value)]),
    ),
    Headers: { Authorization: escapeShareX(apiKey) },
    Body: "MultipartFormData",
    FileFormName: "file",
    URL: "{response}",
  };
}

/**
 * ShareX reads `{...}` in uploader fields as its own syntax and fails on
 * names it doesn't know, so text meant literally, like the `{author}` link
 * preview placeholder, is escaped with backslashes.
 */
export function escapeShareX(text: string): string {
  return text.replace(/[\\{}]/g, "\\$&");
}
