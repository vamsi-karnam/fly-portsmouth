/** Runs the recipes away from the main thread, so that the game never stops for a new sound. */
import { render } from './recipes';

self.onmessage = ({ data }: MessageEvent<string>) => {
  try {
    const { rate, channels } = render(data);
    (self as unknown as Worker).postMessage({ name: data, rate, channels }, channels.map((c) => c.buffer));
  } catch (error) {
    (self as unknown as Worker).postMessage({ name: data, error: String(error) });
  }
};
