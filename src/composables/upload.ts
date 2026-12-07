interface UploadOptions {
  /** Query parameters, e.g. link style & preview settings */
  params?: Record<string, string>;
  /** Called with a 0–1 fraction while the file is sent */
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

interface UploadSession {
  id: string;
  partSize: number;
  parts: number;
}

/** Parts in flight at once; the server caps its memory use regardless. */
const PARALLEL_PARTS = 4;
const ATTEMPTS_PER_PART = 6;

/**
 * Uploads a file with the browser session and resolves to its public URL.
 * The file goes up in parts, several at once: a failed part is retried on
 * its own, and no single request comes near the size limits of the server
 * or a proxy in front of it.
 */
export async function uploadFile(
  file: File,
  { params, onProgress, signal }: UploadOptions = {},
): Promise<string> {
  const query = params ? `?${new URLSearchParams(params)}` : "";
  const session = await $fetch<UploadSession>(`/api/uploads${query}`, {
    method: "POST",
    body: { name: file.name, type: file.type, size: file.size },
    signal,
  });

  // A failing part stops the others; so does the caller's signal
  const stop = new AbortController();
  const stopped = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal;

  const sent = new Array<number>(session.parts).fill(0);
  const report = () =>
    onProgress?.(sent.reduce((sum, bytes) => sum + bytes, 0) / file.size);

  const queue = Array.from({ length: session.parts }, (_, index) => index + 1);
  async function sendParts() {
    for (let number = queue.shift(); number; number = queue.shift()) {
      const start = (number - 1) * session.partSize;
      const index = number - 1;
      await sendPart(
        `/api/uploads/${session.id}/parts/${number}`,
        file.slice(start, start + session.partSize),
        bytes => {
          sent[index] = bytes;
          report();
        },
        stopped,
      );
    }
  }

  try {
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL_PARTS, session.parts) }, () =>
        sendParts().catch(error => {
          stop.abort(error);
          throw error;
        }),
      ),
    );
    const url = await $fetch<string>(`/api/uploads/${session.id}/complete`, {
      method: "POST",
      responseType: "text",
      signal,
    });
    return url.trim();
  } catch (error) {
    // Frees the parts stored so far; abandoned uploads also expire by themselves
    $fetch(`/api/uploads/${session.id}`, { method: "DELETE" }).catch(() => {});
    throw error;
  }
}

class PartError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

/** Sends a part, retrying network errors and busy servers with backoff. */
async function sendPart(
  url: string,
  part: Blob,
  onProgress: (bytes: number) => void,
  signal: AbortSignal,
) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await putPart(url, part, onProgress, signal);
    } catch (error) {
      const retry =
        error instanceof PartError &&
        error.retryable &&
        attempt < ATTEMPTS_PER_PART &&
        !signal.aborted;
      if (!retry) throw error;
      onProgress(0);
      await sleep(error.retryAfter ?? 1000 * 2 ** (attempt - 1), signal);
    }
  }
}

/** One part over XHR, as `fetch` can't report upload progress. */
function putPart(
  url: string,
  part: Blob,
  onProgress: (bytes: number) => void,
  signal: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.upload.onprogress = event => onProgress(event.loaded);
    request.onload = () => {
      const { status } = request;
      if (status >= 200 && status < 300) return resolve();

      let message = `Upload failed (${status})`;
      try {
        message = JSON.parse(request.responseText).message ?? message;
      } catch {}
      const retryAfter = Number(request.getResponseHeader("retry-after"));
      reject(
        new PartError(
          message,
          status >= 500 || status === 408 || status === 429,
          retryAfter > 0 ? retryAfter * 1000 : undefined,
        ),
      );
    };
    request.onerror = () =>
      reject(new PartError("Network error while uploading", true));
    request.onabort = () =>
      reject(new DOMException("Upload cancelled", "AbortError"));
    if (signal.aborted)
      return reject(new DOMException("Upload cancelled", "AbortError"));
    signal.addEventListener("abort", () => request.abort(), { once: true });

    request.send(part);
  });
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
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
