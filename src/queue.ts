/**
 * A Queue is a higher-order function that wraps a Promise-returning function,
 * ensuring it executes only after the previous Promise in the queue resolves.
 */
export type Queue = <T>(fn: () => Promise<T>) => Promise<T>;

/**
 * Creates a sequential execution queue for asynchronous tasks.
 * This is vital for hardware communication, as concurrent writes to BLE or USB
 * endpoints can cause buffer overflows and crash the peripheral natively.
 */
export const makeQueue = (): Queue => {
  let currentTask: Promise<unknown> = Promise.resolve();
  // We create a new promise wrapper for each task so that errors
  // bubble up to the specific caller, without halting the entire queue for subsequent callers.
  return (fn) =>
    new Promise((resolve, reject) => {
      currentTask = currentTask
        .then(() => fn())
        .then(resolve)
        .catch(reject);
    });
};

/**
 * Convenience builder to either return an active queue or a pass-through
 * function if the queue is disabled.
 */
export function getQueue(enabled: boolean): Queue {
  if (enabled) {
    return makeQueue();
  }
  return (fn) => fn();
}
