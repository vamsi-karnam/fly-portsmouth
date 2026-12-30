/** Junction sizes and right of way of all roads. The world has the same function, but one call takes 30 ms, so it runs here. */
import type { RoadData } from '../core/city';
import { roadTopology } from '../world/build/markings';

self.onmessage = (e: MessageEvent<RoadData>) => {
  const t = roadTopology(e.data);
  postMessage(t, { transfer: [t.trim.buffer, t.yields.buffer, t.length.buffer] });
};
