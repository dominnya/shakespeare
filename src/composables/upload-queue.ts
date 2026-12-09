export interface QueuedUpload {
  id: number;
  name: string;
  size: number;
  /** 0–1 while uploading */
  progress: number;
  status: "queued" | "uploading" | "done" | "error";
  /** Files added while others upload join their batch */
  batch: number;
  url?: string;
  path?: string;
  error?: string;
  copied?: boolean;
}

interface Pending {
  item: QueuedUpload;
  file: File;
  params: Record<string, string>;
}

// Files can't live in state, and uploads only ever run in the browser
const pending: Pending[] = [];
let running = false;
let nextId = 0;

/**
 * Uploads started on the Upload page. They live outside the page, so they
 * carry on while the user browses elsewhere in the app, and the list is
 * still there on return.
 */
export function useUploadQueue() {
  const items = useState<QueuedUpload[]>("upload-queue", () => []);
  const batch = useState("upload-queue-batch", () => 0);

  const active = computed(() =>
    items.value.some(
      item => item.status === "queued" || item.status === "uploading",
    ),
  );

  /** Share of the current batch's bytes that are through (or failed). */
  const progress = computed(() => {
    let total = 0;
    let sent = 0;
    for (const item of items.value) {
      if (item.batch !== batch.value) continue;
      const finished = item.status === "done" || item.status === "error";
      total += item.size;
      sent += item.size * (finished ? 1 : item.progress);
    }
    return total ? sent / total : 0;
  });

  /** Queues files with the uploader settings they should use. */
  function add(files: Iterable<File>, params: Record<string, string>) {
    if (!active.value) batch.value++;
    for (const file of files) {
      const item = reactive<QueuedUpload>({
        id: nextId++,
        name: file.name || "Pasted file",
        size: file.size,
        progress: 0,
        status: "queued",
        batch: batch.value,
      });
      items.value.unshift(item);
      pending.push({ item, file, params });
    }
    void drain();
  }

  return { items, active, progress, add };
}

/** One file at a time keeps progress meaningful and the server unflooded. */
async function drain() {
  if (running) return;
  running = true;
  try {
    for (let next = pending.shift(); next; next = pending.shift()) {
      const { item, file, params } = next;
      item.status = "uploading";
      try {
        item.url = await uploadFile(file, {
          params,
          onProgress: progress => (item.progress = progress),
        });
        // Direct links (`/slug.ext`) are the file, the page is `/slug`
        item.path = new URL(item.url).pathname.replace(/\.[^/]*$/, "");
        item.status = "done";
      } catch (cause) {
        item.error = errorMessage(cause);
        item.status = "error";
      }
    }
  } finally {
    running = false;
  }
}
