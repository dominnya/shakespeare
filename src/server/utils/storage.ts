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

export async function putObject(
  key: string,
  data: Blob,
  contentType: string,
): Promise<void> {
  await getStorage().write(key, data, { type: contentType });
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
  const { endpoint, region, bucket, virtualHostedStyle } = getConfig();

  try {
    await getStorage().list({ maxKeys: 1 });
    return "exists";
  } catch (error) {
    if ((error as { code?: string }).code !== "NoSuchBucket") throw error;
  }

  const url = new URL(endpoint);
  if (virtualHostedStyle) url.hostname = `${bucket}.${url.hostname}`;
  else url.pathname = `/${bucket}`;

  // Regions other than us-east-1 must be stated explicitly on AWS
  const body =
    region === "us-east-1"
      ? ""
      : `<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><LocationConstraint>${region}</LocationConstraint></CreateBucketConfiguration>`;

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

/** AWS Signature Version 4 headers for a single request. */
async function signRequest(method: string, url: URL, body: string) {
  const { region, accessKeyId, secretAccessKey } = getConfig();

  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payloadHash = hex(
    await crypto.subtle.digest("SHA-256", encoder.encode(body)),
  );
  const scope = `${date}/${region}/s3/aws4_request`;

  const headers: Record<string, string> = {
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  const signedHeaders = Object.keys(headers).join(";");

  const canonicalRequest = [
    method,
    url.pathname,
    "",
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
