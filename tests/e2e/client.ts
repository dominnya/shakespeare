export const baseURL = (
  process.env.BASE_URL ?? "http://localhost:3000"
).replace(/\/$/, "");

/** Minimal cookie-keeping HTTP client, one per simulated browser. */
export class Client {
  private cookies = new Map<string, string>();

  async request(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    // Better Auth rejects cookie-authenticated mutations without an Origin
    headers.set("origin", baseURL);
    if (this.cookies.size)
      headers.set(
        "cookie",
        [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
      );

    const response = await fetch(`${baseURL}${path}`, {
      ...init,
      headers,
      redirect: "manual",
    });

    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(";");
      const index = pair?.indexOf("=") ?? -1;
      if (!pair || index < 0) continue;
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      if (value) this.cookies.set(name, value);
      else this.cookies.delete(name);
    }

    return response;
  }

  json(path: string, method: string, body?: unknown): Promise<Response> {
    return this.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  signIn(username: string, password: string) {
    return this.json("/api/auth/sign-in/username", "POST", {
      username,
      password,
    });
  }
}

export function upload(
  client: Client | null,
  file: File,
  { apiKey, query = "" }: { apiKey?: string; query?: string } = {},
): Promise<Response> {
  const form = new FormData();
  form.append("file", file);
  const init: RequestInit = {
    method: "POST",
    body: form,
    headers: apiKey ? { authorization: apiKey } : {},
  };
  return client
    ? client.request(`/api/files${query}`, init)
    : fetch(`${baseURL}/api/files${query}`, init);
}

export const slugOf = (url: string) => new URL(url).pathname.slice(1);
