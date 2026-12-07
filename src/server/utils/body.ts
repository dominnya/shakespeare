import { createError, getRequestHeader, getRequestWebStream } from "h3";

import type { H3Event } from "h3";

/**
 * Nitro hands request bodies to handlers as one buffer, which for uploads
 * of many gigabytes would sit in memory whole. The production entry parks
 * upload bodies here instead and passes their id in a header, so upload
 * handlers read them as they arrive.
 */
export const BODY_HEADER = "x-shakespeare-body";

const parked = new Map<string, ReadableStream<Uint8Array>>();

/** Uploads stream; every other request has a small body. */
export function streamsBody(method: string, pathname: string): boolean {
  return (
    (method === "POST" && pathname === "/api/files") ||
    (method === "PUT" && /^\/api\/uploads\/[^/]+\/parts\/\d+$/.test(pathname))
  );
}

/**
 * Parks a body and points `headers` at it. The returned function drops the
 * body if no handler took it.
 */
export function parkBody(
  body: ReadableStream<Uint8Array>,
  headers: Headers,
): () => void {
  const id = crypto.randomUUID();
  parked.set(id, body);
  headers.set(BODY_HEADER, id);
  return () => {
    if (parked.delete(id)) body.cancel().catch(() => {});
  };
}

/** The request body as a stream, without reading it into memory first. */
export function requestBody(event: H3Event): ReadableStream<Uint8Array> {
  const id = getRequestHeader(event, BODY_HEADER);
  const body = id ? parked.get(id) : undefined;
  if (id && body) {
    parked.delete(id);
    return body;
  }
  // Dev server and other presets: Nitro's own, buffered stream
  const stream = getRequestWebStream(event);
  if (!stream)
    throw createError({ statusCode: 400, message: "The request has no body." });
  return stream;
}

/**
 * Iterates what the client sends. A dropped connection is the client's
 * doing, so it becomes a 400 rather than an unhandled server error.
 */
export async function* fromClient(
  stream: AsyncIterable<Uint8Array>,
): AsyncGenerator<Uint8Array> {
  try {
    for await (const chunk of stream) yield chunk;
  } catch (cause) {
    throw createError({
      statusCode: 400,
      message: "The upload was interrupted.",
      cause,
    });
  }
}

/** Reads a body of exactly `size` bytes; any other length is refused. */
export async function readExactly(
  stream: ReadableStream<Uint8Array>,
  size: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const data = new Uint8Array(size);
  let filled = 0;
  // Leaving the loop early cancels the rest of the stream
  for await (const chunk of fromClient(stream)) {
    if (filled + chunk.length > size) throw lengthMismatch(size);
    data.set(chunk, filled);
    filled += chunk.length;
  }
  if (filled !== size) throw lengthMismatch(size);
  return data;
}

function lengthMismatch(size: number) {
  return createError({
    statusCode: 400,
    message: `Expected a body of ${size} bytes.`,
  });
}

/**
 * Reads a small request body whole, or returns `null` when it's over `cap`
 * bytes, before reading more than that.
 */
export async function readCapped(
  request: Request,
  cap: number,
): Promise<ArrayBuffer | null> {
  const declared = Number(request.headers.get("content-length"));
  if (declared > cap) return null;
  if (declared > 0) return request.arrayBuffer();

  // Chunked bodies don't say their length up front
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.length;
    if (size > cap) return null;
    chunks.push(chunk);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body.buffer;
}
