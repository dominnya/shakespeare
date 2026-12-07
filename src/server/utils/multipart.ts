import { Readable } from "node:stream";

import busboy from "busboy";

export interface StreamedFile {
  name: string;
  type: string;
  /** The file's bytes as they arrive; consume it or call `discard` */
  stream: AsyncIterable<Uint8Array>;
  discard: () => void;
}

/**
 * Finds the first file in a `multipart/form-data` stream without buffering
 * it. ShareX lets users pick the field name, so any field will do. Resolves
 * to `null` when the form has no file.
 */
export function firstFile(
  body: ReadableStream<Uint8Array>,
  contentType: string,
  limit: number,
): Promise<StreamedFile | null> {
  const source = Readable.fromWeb(body as never);
  const parser = busboy({
    headers: { "content-type": contentType },
    // One byte over the limit is enough to tell a file is too large
    limits: { files: 1, fileSize: limit + 1, fields: 50, fieldSize: 64 * 1024 },
  });

  return new Promise((resolve, reject) => {
    const discard = () => {
      source.destroy();
      parser.destroy();
    };
    parser.once("file", (_field, stream, info) =>
      resolve({
        name: info.filename ?? "",
        type: info.mimeType ?? "",
        stream,
        discard,
      }),
    );
    parser.once("close", () => resolve(null));
    parser.once("error", error =>
      reject(
        createError({
          statusCode: 400,
          message: `Malformed form data: ${(error as Error).message}`,
        }),
      ),
    );
    source.once("error", error => parser.destroy(error));
    source.pipe(parser);
  });
}
