/**
 * Upload data passes through memory a part at a time. A budget caps how
 * much of it the server holds at once, however many uploads run: past it,
 * uploads wait their turn, which slows their senders down instead of
 * running the server out of memory.
 */
export class MemoryBudget {
  private used = 0;
  private queue: { bytes: number; grant: () => void }[] = [];

  constructor(readonly limit: number) {}

  /**
   * Waits until `bytes` fit, first come first served, and resolves to the
   * function that gives them back. A request larger than the whole budget
   * runs alone rather than never.
   */
  reserve(bytes: number, signal?: AbortSignal): Promise<() => void> {
    const size = Math.min(bytes, this.limit);
    return new Promise((resolve, reject) => {
      const grant = () => {
        this.used += size;
        let released = false;
        resolve(() => {
          if (released) return;
          released = true;
          this.used -= size;
          this.drain();
        });
      };
      if (this.queue.length === 0 && this.used + size <= this.limit)
        return grant();

      const entry = { bytes: size, grant };
      this.queue.push(entry);
      signal?.addEventListener(
        "abort",
        () => {
          const index = this.queue.indexOf(entry);
          if (index < 0) return;
          this.queue.splice(index, 1);
          reject(signal.reason);
          this.drain();
        },
        { once: true },
      );
    });
  }

  get inUse(): number {
    return this.used;
  }

  private drain() {
    let next = this.queue[0];
    while (next && this.used + next.bytes <= this.limit) {
      this.queue.shift();
      next.grant();
      next = this.queue[0];
    }
  }
}

/** UPLOAD_MEMORY_BUDGET in bytes, 256 MiB by default. */
export const uploadMemory = new MemoryBudget(
  Number(process.env.UPLOAD_MEMORY_BUDGET) || 256 * 1024 * 1024,
);
