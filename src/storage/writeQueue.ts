/**
 * Serializes asynchronous persistence tasks and coalesces redundant full-vault
 * snapshot writes so rapid bursts only flush the latest snapshot once.
 */
export class WriteQueue {
  private tail: Promise<void> = Promise.resolve();
  private pendingLatestFactory: (() => Promise<void>) | null = null;
  private latestScheduledPromise: Promise<void> | null = null;

  enqueue(task: () => Promise<void>): Promise<void> {
    const next = this.tail.then(task, task);
    this.tail = next.catch(() => undefined);
    return next;
  }

  scheduleLatest(taskFactory: () => Promise<void>): Promise<void> {
    if (!this.latestScheduledPromise) {
      const firstTask = taskFactory;
      const runner = this.enqueue(async () => {
        await firstTask();
        while (this.pendingLatestFactory) {
          const nextTask = this.pendingLatestFactory;
          this.pendingLatestFactory = null;
          await nextTask();
        }
      }).finally(() => {
        if (this.latestScheduledPromise === runner) {
          this.latestScheduledPromise = null;
        }
      });
      this.latestScheduledPromise = runner;
      return runner;
    }
    this.pendingLatestFactory = taskFactory;
    return this.latestScheduledPromise;
  }

  flush(): Promise<void> {
    return this.tail.then(() =>
      this.latestScheduledPromise ? this.flush() : undefined,
    );
  }
}
