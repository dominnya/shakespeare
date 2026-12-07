interface UploadOptions {
  /** Query parameters, e.g. link style & preview settings */
  params?: Record<string, string>;
  /** Called with a 0–1 fraction while the file is sent */
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

/**
 * Uploads a file with the browser session and resolves to its public URL.
 * Uses XHR because `fetch` can't report upload progress.
 */
export function uploadFile(
  file: File,
  { params, onProgress, signal }: UploadOptions = {},
) {
  return new Promise<string>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const form = new FormData();
    form.append("file", file);

    const query = params ? `?${new URLSearchParams(params)}` : "";
    request.open("POST", `/api/files${query}`);
    request.upload.onprogress = event => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve(request.responseText.trim());
        return;
      }

      let message = `Upload failed (${request.status})`;
      try {
        message = JSON.parse(request.responseText).message ?? message;
      } catch {}
      reject(new Error(message));
    };
    request.onerror = () => reject(new Error("Network error while uploading"));
    request.onabort = () =>
      reject(new DOMException("Upload cancelled", "AbortError"));
    signal?.addEventListener("abort", () => request.abort());

    request.send(form);
  });
}

/** Path to the raw content of an upload URL returned by {@link uploadFile}. */
export function rawPath(url: string): string {
  return `${new URL(url).pathname}/raw`;
}

/**
 * Resolves the avatar picked in a file/URL field: uploads a file, or
 * validates a pasted link.
 */
export async function resolveAvatar(
  file: File | undefined,
  url: string,
): Promise<string | undefined> {
  if (file?.size) {
    if (!file.type.startsWith("image/"))
      throw new Error("The avatar has to be an image.");
    return rawPath(await uploadFile(file));
  }

  const link = url.trim();
  if (!link) return;

  try {
    const parsed = new URL(link);
    if (parsed.protocol === "https:" || parsed.protocol === "http:")
      return parsed.href;
  } catch {}
  throw new Error("The avatar link has to be an http(s) URL.");
}
