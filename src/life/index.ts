/** PLACEHOLDER city life. The life agent replaces this file. Keep the export names. */
import type { GameSystem, LifeApi } from '../core/contracts';

export class Life implements GameSystem, LifeApi {
  readonly name = 'life';
  readonly surfaces = { surfaceAt: () => null };
  readonly stats = { people: 0, vehicles: 0, boats: 0 };
  bustle = 0;
  wanted = 0;
  targets(): [] {
    return [];
  }
}
