/** Waits before each new try, ms. A phone often loses the connection for a few seconds, for example between two cells. */
export const WAITS: readonly number[] = [300, 1200, 3500];

/** Seconds before a new round of tries, for the parts that the game can do without for a while. */
export const LATER = 30;

/** Does a download again when it fails. The last error goes to the caller. */
export async function again<T>(work: () => Promise<T>, waits = WAITS): Promise<T> {
  for (const wait of waits) {
    try {
      return await work();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return work();
}
