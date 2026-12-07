let startup: Promise<void> = Promise.resolve();

export function trackStartup(tasks: Promise<void>) {
  startup = tasks;
}

/** Settles once the startup plugin finished migrating & preparing storage. */
export function waitForStartup(): Promise<void> {
  return startup;
}
