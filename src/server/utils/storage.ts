import type { S3Client } from "bun";

interface StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  virtualHostedStyle: boolean;
}

let config: StorageConfig | undefined;
let client: S3Client | undefined;

/** Reads S3 settings lazily so a misconfiguration surfaces as a clear error. */
function getConfig(): StorageConfig {
  if (config) return config;

  const env = process.env;
  const missing = [
    "S3_ENDPOINT",
    "S3_BUCKET_NAME",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
  ].filter(name => !env[name]);

  if (missing.length > 0)
    throw new Error(
      `Missing storage environment variables: ${missing.join(", ")}`,
    );

  let endpoint = (env.S3_ENDPOINT as string).replace(/\/+$/, "");
  // Older configurations only provided a hostname and implied HTTPS
  if (!/^https?:\/\//.test(endpoint)) endpoint = `https://${endpoint}`;

  config = {
    endpoint,
    region: env.S3_REGION || "us-east-1",
    bucket: env.S3_BUCKET_NAME as string,
    accessKeyId: env.S3_ACCESS_KEY_ID as string,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY as string,
    virtualHostedStyle: env.S3_VIRTUAL_HOSTED_STYLE === "true",
  };
  return config;
}

export function getStorage(): S3Client {
  client ??= new Bun.S3Client(getConfig());
  return client;
}

export async function deleteObjects(keys: string[]): Promise<void> {
  const storage = getStorage();
  const results = await Promise.allSettled(
    keys.map(key => storage.delete(key)),
  );

  for (const [index, result] of results.entries()) {
    if (result.status === "rejected")
      console.error(`Failed to delete object "${keys[index]}"`, result.reason);
  }
}

/**
 * Creates the configured bucket when it doesn't exist yet. Bun's S3 client
 * only covers object operations, so CreateBucket is signed by hand.
 */
export async function ensureBucket(): Promise<"exists" | "created"> {
  const { region, bucket } = getConfig();

  try {
    await getStorage().list({ maxKeys: 1 });
    return "exists";
  } catch (error) {
    if ((error as { code?: string }).code !== "NoSuchBucket") throw error;
  }

  // Regions other than us-east-1 must be stated explicitly on AWS
  const body =
    region === "us-east-1"
      ? ""
      : `<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><LocationConstraint>${region}</LocationConstraint></CreateBucketConfiguration>`;

  const url = storageURL();
  const response = await fetch(url, {
    method: "PUT",
    body: body || undefined,
    headers: await signRequest("PUT", url, body),
  });

  // Another instance may have won the race
  if (!response.ok && response.status !== 409)
    throw new Error(
      `Failed to create bucket "${bucket}": ${response.status} ${await response.text()}`,
    );

  return "created";
}

/*
 * Multipart uploads store a file as separately sent parts and assemble them
 * at the end, so no request has to carry, or buffer, the whole file. Bun's
 * S3 client only streams within one request, so these are signed by hand.
 */

/** Starts a multipart upload and returns its id. */
export async function createMultipartUpload(
  key: string,
  contentType: string,
): Promise<string> {
  const response = await storageRequest("POST", key, { uploads: "" }, "", {
    "content-type": contentType,
  });
  const id = (await response.text()).match(
    /<UploadId>([^<]+)<\/UploadId>/,
  )?.[1];
  if (!id) throw new Error(`Storage didn't start an upload for "${key}"`);
  return id;
}

/** Stores one part (1-based) and returns its ETag. */
export async function uploadPart(
  key: string,
  uploadId: string,
  number: number,
  data: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const response = await storageRequest(
    "PUT",
    key,
    { partNumber: String(number), uploadId },
    data,
  );
  const etag = response.headers.get("etag");
  if (!etag) throw new Error(`Storage returned no ETag for part ${number}`);
  return etag;
}

/** Assembles the parts, in order, into the object. */
export async function completeMultipartUpload(
  key: string,
  uploadId: string,
  parts: { number: number; etag: string }[],
): Promise<void> {
  const body = `<CompleteMultipartUpload>${parts
    .map(
      part =>
        `<Part><PartNumber>${part.number}</PartNumber><ETag>${escapeXml(part.etag)}</ETag></Part>`,
    )
    .join("")}</CompleteMultipartUpload>`;
  const response = await storageRequest("POST", key, { uploadId }, body);
  // S3 can report a failed assembly in a 200 response
  const result = await response.text();
  if (result.includes("<Error>"))
    throw new Error(`Storage couldn't assemble "${key}": ${result}`);
}

/** Drops a multipart upload and the parts stored so far. */
export async function abortMultipartUpload(
  key: string,
  uploadId: string,
): Promise<void> {
  await storageRequest("DELETE", key, { uploadId }).catch(error => {
    // Already completed or aborted
    if (!String(error).includes("NoSuchUpload")) throw error;
  });
}

/** The bucket URL, or an object's, in path or virtual-hosted style. */
function storageURL(key?: string, query: Record<string, string> = {}): URL {
  const { endpoint, bucket, virtualHostedStyle } = getConfig();
  const url = new URL(endpoint);
  const path = key ? `/${key.split("/").map(encodeRFC3986).join("/")}` : "";
  if (virtualHostedStyle) {
    url.hostname = `${bucket}.${url.hostname}`;
    url.pathname = path || "/";
  } else {
    url.pathname = `/${bucket}${path}`;
  }
  url.search = canonicalQuery(query);
  return url;
}

async function storageRequest(
  method: string,
  key: string,
  query: Record<string, string>,
  body: string | Uint8Array<ArrayBuffer> = "",
  headers: Record<string, string> = {},
): Promise<Response> {
  const url = storageURL(key, query);
  const response = await fetch(url, {
    method,
    body: body.length ? body : undefined,
    headers: await signRequest(method, url, body, headers),
  });
  if (!response.ok)
    throw new Error(
      `Storage ${method} ${url.pathname} failed: ${response.status} ${await response.text()}`,
    );
  return response;
}

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** URI encoding as S3 signs it: RFC 3986, so `!'()*` too. */
function encodeRFC3986(text: string): string {
  return encodeURIComponent(text).replace(
    /[!'()*]/g,
    char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function canonicalQuery(query: Record<string, string>): string {
  return Object.keys(query)
    .sort()
    .map(name => `${encodeRFC3986(name)}=${encodeRFC3986(query[name] ?? "")}`)
    .join("&");
}

const encoder = new TextEncoder();

async function hmac(key: BufferSource, data: string) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(data));
}

function hex(buffer: ArrayBuffer): string {
  return Buffer.from(buffer).toString("hex");
}

/**
 * AWS Signature Version 4 headers for a single request. Text bodies are
 * hashed into the signature; binary part bodies are sent unsigned, which
 * saves hashing every byte of large uploads.
 */
async function signRequest(
  method: string,
  url: URL,
  body: string | Uint8Array,
  extraHeaders: Record<string, string> = {},
) {
  const { region, accessKeyId, secretAccessKey } = getConfig();

  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payloadHash =
    typeof body === "string"
      ? hex(await crypto.subtle.digest("SHA-256", encoder.encode(body)))
      : "UNSIGNED-PAYLOAD";
  const scope = `${date}/${region}/s3/aws4_request`;

  const unsorted: Record<string, string> = {
    ...extraHeaders,
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  const headers = Object.fromEntries(
    Object.keys(unsorted)
      .sort()
      .map(name => [name, unsorted[name] as string]),
  );
  const signedHeaders = Object.keys(headers).join(";");

  const canonicalRequest = [
    method,
    url.pathname,
    url.search.slice(1),
    ...Object.entries(headers).map(([name, value]) => `${name}:${value}`),
    "",
    signedHeaders,
    payloadHash,
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    hex(
      await crypto.subtle.digest("SHA-256", encoder.encode(canonicalRequest)),
    ),
  ].join("\n");

  let signingKey = await hmac(encoder.encode(`AWS4${secretAccessKey}`), date);
  for (const part of [region, "s3", "aws4_request"])
    signingKey = await hmac(signingKey, part);

  const signature = hex(await hmac(signingKey, stringToSign));

  const { host: _, ...rest } = headers;
  return {
    ...rest,
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}
