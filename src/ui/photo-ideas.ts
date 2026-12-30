/** A few pictures worth the flight. An idea is done when a saved picture shows the place in the right light. */
import type { EnvironmentState } from '../core/contracts';

export interface Idea {
  id: string;
  /** Landmark id from the catalogue. */
  place: string;
  name: string;
  text: string;
  light: 'day' | 'low' | 'dark';
}

export const IDEAS: readonly Idea[] = [
  { id: 'guildhall-lights', place: 'guildhall', name: 'The Guildhall after dark', text: 'In the evening its front glows and slowly changes colour.', light: 'dark' },
  { id: 'tower-sunset', place: 'spinnaker-tower', name: 'Spinnaker Tower in a low sun', text: 'Sunrise or sunset, with the harbour behind it.', light: 'low' },
  { id: 'warrior-day', place: 'hms-warrior', name: 'HMS Warrior at the quay', text: 'By daylight, with all three masts in the picture.', light: 'day' },
  { id: 'pier-sunrise', place: 'south-parade-pier', name: 'First light at South Parade Pier', text: 'The beach is quiet and the sun is low over the sea.', light: 'low' },
];

export function lightNow({ sunElevation }: Pick<EnvironmentState, 'sunElevation'>): Idea['light'] {
  return sunElevation > 9 ? 'day' : sunElevation > -5 ? 'low' : 'dark';
}
