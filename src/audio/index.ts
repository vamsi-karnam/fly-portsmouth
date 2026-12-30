/** PLACEHOLDER audio (silent). The audio agent replaces this file. Keep the export names. */
import type { AudioApi, GameSystem } from '../core/contracts';

export class Audio implements GameSystem, AudioApi {
  readonly name = 'audio';
  muted = false;
  volume = 0.8;
  play(): void {}
  say(): string | null {
    return null;
  }
  unlock(): void {}
}
