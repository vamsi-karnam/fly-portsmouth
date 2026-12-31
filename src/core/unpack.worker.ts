/** Unpacks one city file after the other, beside the game. */
import { unsqueeze } from './squeeze/file';

onmessage = ({ data }: MessageEvent<{ id: number; file: ArrayBuffer }>) => {
  try {
    const plain = unsqueeze(new Uint8Array(data.file));
    postMessage({ id: data.id, plain }, { transfer: [plain] });
  } catch (error) {
    postMessage({ id: data.id, error: String(error) });
  }
};
