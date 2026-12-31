/** Junction sizes and right of way of all roads. The world has the same function, but one call takes 30 ms, so it runs here. */
import type { RoadData } from '../core/city';
import { roadTopology } from '../world/build/markings';

self.onmessage = (e: MessageEvent<RoadData>) => {
  const { trim, yields, length } = roadTopology(e.data);
  postMessage({ trim, yields, length }, { transfer: [trim.buffer, yields.buffer, length.buffer] });
};
