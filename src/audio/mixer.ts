/**
 * The mixing desk. Everything of the world goes through one fader that closes when the game pauses. Sounds of the
 * screens (camera, postcards) have their own way, so that they also play while the city stands still.
 */
export class Mixer {
  readonly master: GainNode;
  /** Wing beats and wind. */
  readonly flight: GainNode;
  /** Sea, city, weather. */
  readonly beds: GainNode;
  /** Engines and horns, bells, splats. */
  readonly world: GainNode;
  readonly voices: GainNode;
  readonly screens: GainNode;
  private readonly game: GainNode;

  constructor(private readonly audio: BaseAudioContext) {
    const gain = (value: number, out: AudioNode) => {
      const g = audio.createGain();
      g.gain.value = value;
      g.connect(out);
      return g;
    };
    // Gentle limiter: strong beats in a storm must not distort.
    const limit = audio.createDynamicsCompressor();
    limit.threshold.value = -9;
    limit.knee.value = 8;
    limit.ratio.value = 8;
    limit.attack.value = 0.004;
    limit.release.value = 0.18;
    limit.connect(audio.destination);
    this.master = gain(0, limit);
    this.screens = gain(0.8, this.master);
    this.game = gain(0, this.master);
    this.flight = gain(1, this.game);
    this.beds = gain(1, this.game);
    this.world = gain(1, this.game);
    this.voices = gain(1.35, this.game);
  }

  /** Volume of everything, 0 when muted. */
  volume(v: number): void {
    this.master.gain.setTargetAtTime(v, this.audio.currentTime, v ? 0.2 : 0.06);
  }

  run(on: boolean): void {
    this.game.gain.setTargetAtTime(on ? 1 : 0, this.audio.currentTime, on ? 0.25 : 0.08);
  }

  /** Makes room for the voices: 0 = nobody speaks, 1 = somebody speaks close to the gull. */
  duck(amount: number, t: number): void {
    const time = amount > 0.05 ? 0.08 : 0.5;
    this.flight.gain.setTargetAtTime(1 - 0.35 * amount, t, time);
    this.beds.gain.setTargetAtTime(1 - 0.5 * amount, t, time);
    this.world.gain.setTargetAtTime(1 - 0.4 * amount, t, time);
  }
}
