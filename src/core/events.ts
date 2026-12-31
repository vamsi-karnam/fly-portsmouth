import type { Vector3 } from 'three';
import type { Carrier, SnatchTarget, SoundSource, ViewMode } from './contracts';

/** All messages between systems. Add a message here before you use it. */
export interface GameEvents {
  /** The player pressed start on the title screen. */
  'game:start': Record<string, never>;
  'game:pause': { reason: 'user' | 'panel' | 'hidden' | 'photo' };
  'game:resume': Record<string, never>;

  'player:takeoff': { reason: 'input' | 'shooed' | 'shaken' };
  /** The bird jumped out of the way of a vehicle or a boat. */
  'player:dodge': { source: SoundSource };
  'player:perch': { x: number; y: number; z: number; label?: string; carrier?: Carrier };
  'player:view': { view: ViewMode };
  'player:squawk': { at: Vector3 };
  'player:dropping': { from: Vector3; velocity: Vector3 };
  'player:splash': { at: Vector3 };
  'player:boundary': Record<string, never>;
  'player:bump': { speed: number };
  /** One down stroke of the wings. power: 0 to 1. The message object is reused, so do not keep it. */
  'player:flap': { power: number };

  'snatch:start': { target: SnatchTarget };
  /** The beak reached the target. */
  'snatch:contact': { target: SnatchTarget; success: boolean };
  /** The bird is back at its first height and the player has control again. */
  'snatch:end': { success: boolean };

  /** A person or driver said something. The screen shows a speech bubble at this place. */
  speech: { text: string; at: Vector3; who: 'person' | 'driver'; /** The speaker: nobody has two bubbles at the same time. */ by: object };
  'life:splat': { at: Vector3; on: 'person' | 'vehicle' | 'statue' | 'ground' };
  'life:startled': { at: Vector3; count: number };
  'life:shoo': { at: Vector3 };
  'life:horn': { at: Vector3; kind: 'car' | 'van' | 'bus' | 'lorry' | 'boat' | 'ferry' };
  'life:ride': { carrier: Carrier; seconds: number };
  'life:wanted': { level: number };

  'score:add': { points: number; reason: string; at?: Vector3 };
  'postcard:found': { id: string };
  'challenge:start': { id: string };
  'challenge:end': { id: string; success: boolean; score: number };

  'ui:open': { panel: 'map' | 'menu' | 'sources' | 'postcards' | 'photo' | 'challenges' | 'events' | 'help' };
  'ui:close': Record<string, never>;
}

type Handler<T> = (message: T) => void;

export class EventBus {
  private readonly handlers = new Map<keyof GameEvents, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(type: K, handler: Handler<GameEvents[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(handler as Handler<never>);
    return () => void set.delete(handler as Handler<never>);
  }

  emit<K extends keyof GameEvents>(type: K, message: GameEvents[K]): void {
    this.handlers.get(type)?.forEach((handler) => (handler as Handler<GameEvents[K]>)(message));
  }
}
