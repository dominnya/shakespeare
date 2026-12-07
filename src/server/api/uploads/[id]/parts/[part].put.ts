/**
 * ## Upload one part
 *
 * The body is the part's raw bytes, exactly as long as the part (the last
 * one may be shorter). Sending a part again replaces it. When the server's
 * upload memory is busy for too long, it answers 503 with `Retry-After`.
 */
export default defineEventHandler(async event => {
  const authorId = await requireUploader(event);
  const session = await findSession(getRouterParam(event, "id"), authorId);

  const number = Number(getRouterParam(event, "part"));
  const length = partLength(session.size ?? 0, session.part_size, number);
  if (length === null)
    throw createError({ statusCode: 400, message: `No part ${number}.` });
  if (Number(getRequestHeader(event, "content-length")) !== length)
    throw createError({
      statusCode: 400,
      message: `Part ${number} must be ${length} bytes.`,
    });

  const release = await uploadMemory
    .reserve(length, AbortSignal.timeout(30_000))
    .catch(() => {
      setResponseHeader(event, "retry-after", 5);
      throw createError({
        statusCode: 503,
        message: "The server is busy with other uploads, try again shortly.",
      });
    });
  try {
    await storePart(
      session,
      number,
      await readExactly(requestBody(event), length),
    );
  } finally {
    release();
  }

  setResponseStatus(event, 204);
  return null;
});
