/** Controllers of the traffic lights, with the UK order: red, red and amber, green, amber, red. No rendering here. */
import { hash2 } from '../../core/rng';
import type { Crossing, Network } from './network';
import { wrapAngle } from './path';

export type Light = 'red' | 'redAmber' | 'green' | 'amber' | 'flashAmber';
export type Figure = 'stop' | 'go' | 'flashGo';

const TIME = { least: 8, most: 27, amber: 3, allRed: 2, redAmber: 2, walk: 7, clear: 6 } as const;

type Stage = 'green' | 'amber' | 'allRed' | 'walk' | 'clear' | 'redAmber';

class Controller {
  readonly phases: number[][] = [];
  readonly crossings: Crossing[] = [];
  phase = 0;
  stage: Stage = 'green';
  t = 0;
  /** Vehicles that wait for or come to each phase. Counted again in every step of the traffic. */
  readonly demand: number[] = [];
  walkers = false;
  x = 0;
  z = 0;

  constructor(readonly group: number, items: { control: number; heading: number; x: number; z: number }[]) {
    // Roads that face each other get green together; each other direction has its own turn.
    const axes: number[] = [];
    for (const i of items) {
      this.x += i.x / items.length;
      this.z += i.z / items.length;
      let k = axes.findIndex((a) => Math.abs(wrapAngle((i.heading - a) * 2)) < 1.35);
      if (k < 0) {
        k = axes.length;
        axes.push(i.heading);
        this.phases.push([]);
        this.demand.push(0);
      }
      this.phases[k]!.push(i.control);
    }
    if (this.phases.length === 1) {
      // Only one direction is on the map: give the other one a turn that nobody sees.
      this.phases.push([]);
      this.demand.push(0);
    }
    this.phase = Math.floor(hash2(group, 3) * this.phases.length);
    this.t = hash2(group, 9) * 15;
  }
}

class Lone {
  t = 20;
  stage: 'go' | 'amber' | 'red' | 'walk' | 'clear' | 'redAmber' = 'go';
  readonly pelican: boolean;
  constructor(readonly crossing: Crossing) {
    this.pelican = hash2(crossing.id, 21) < 0.35;
  }
}

export class SignalSystem {
  /** Light for the vehicles at each control. */
  readonly light: Light[];
  readonly controllers = new Map<number, Controller>();
  private readonly lone: Lone[] = [];
  private readonly phaseOf = new Map<number, [Controller, number]>();
  /** Called when a control changes. */
  onChange: ((control: number, light: Light, figure: Figure | undefined) => void) | null = null;
  /** People may cross from now: the signal beeps. */
  onWalk: ((x: Crossing) => void) | null = null;

  constructor(private readonly net: Network) {
    this.light = new Array<Light>(net.roads.controls.edge.length).fill('green');
    for (const [group, items] of net.groups) {
      const c = new Controller(group, items);
      this.controllers.set(group, c);
      for (const [k, controls] of c.phases.entries()) for (const control of controls) this.phaseOf.set(control, [c, k]);
    }
    for (const crossing of net.crossings) {
      if (crossing.kind !== 'signal') continue;
      const c = this.controllers.get(crossing.group);
      if (c) c.crossings.push(crossing);
      else this.lone.push(new Lone(crossing));
    }
    for (const [control, [c, k]] of this.phaseOf) this.light[control] = this.of(c, k);
  }

  /** Sends the state of every light once, for the start. */
  announce(): void {
    for (const [control, [c, k]] of this.phaseOf) this.set(control, this.of(c, k), undefined, true);
    for (const crossing of this.net.crossings) if (crossing.kind === 'signal') this.cross(crossing, 'green', 'stop', true);
  }

  /** A vehicle waits for this control or comes to it. */
  ask(control: number): void {
    const p = this.phaseOf.get(control);
    if (p) p[0].demand[p[1]]!++;
  }

  private of(c: Controller, phase: number): Light {
    const next = (c.phase + 1) % c.phases.length;
    if (c.stage === 'green') return phase === c.phase ? 'green' : 'red';
    if (c.stage === 'amber') return phase === c.phase ? 'amber' : 'red';
    if (c.stage === 'redAmber') return phase === next ? 'redAmber' : 'red';
    return 'red';
  }

  update(dt: number): void {
    for (const c of this.controllers.values()) this.run(c, dt);
    for (const l of this.lone) this.runLone(l, dt);
  }

  private run(c: Controller, dt: number): void {
    c.t += dt;
    // Somebody who comes when the lights already change waits for the next round. Otherwise the crossing would go from
    // green to red without amber.
    if (!c.walkers && c.stage === 'green') c.walkers = c.crossings.some((x) => x.waiting > 0);
    const others = c.walkers || c.demand.some((d, k) => d > 0 && k !== c.phase);
    const mine = c.demand[c.phase]!;
    let next: Stage | null = null;
    switch (c.stage) {
      case 'green':
        if (c.t > TIME.most || (c.t > TIME.least && others && (mine === 0 || c.t > TIME.least + mine * 2.5))) next = 'amber';
        break;
      case 'amber': if (c.t >= TIME.amber) next = 'allRed'; break;
      case 'allRed': if (c.t >= TIME.allRed) next = c.walkers ? 'walk' : 'redAmber'; break;
      case 'walk': if (c.t >= TIME.walk) next = 'clear'; break;
      case 'clear': if (c.t >= TIME.clear && (c.t > 14 || c.crossings.every((x) => x.walking === 0))) next = 'redAmber'; break;
      case 'redAmber': if (c.t >= TIME.redAmber) next = 'green'; break;
    }
    if (next) {
      if (next === 'green') c.phase = (c.phase + 1) % c.phases.length;
      if (c.stage === 'clear') c.walkers = false;
      c.stage = next;
      c.t = 0;
      for (const [k, controls] of c.phases.entries()) for (const control of controls) this.set(control, this.of(c, k));
      const closing = c.walkers && (c.stage === 'amber' || c.stage === 'allRed');
      const light: Light = c.stage === 'walk' || c.stage === 'clear' ? 'red' : closing ? (c.stage === 'amber' ? 'amber' : 'red') : 'green';
      const figure: Figure = c.stage === 'walk' ? 'go' : c.stage === 'clear' ? 'flashGo' : 'stop';
      for (const x of c.crossings) this.cross(x, light, figure);
    }
    c.demand.fill(0);
  }

  private runLone(l: Lone, dt: number): void {
    const x = l.crossing;
    l.t += dt;
    if (x.waiting > 0 && l.stage === 'go') x.asked += dt;
    switch (l.stage) {
      case 'go':
        if (x.asked > 2.5 && l.t > 14) this.lonely(l, 'amber', 'amber', 'stop');
        break;
      case 'amber': if (l.t >= TIME.amber) this.lonely(l, 'red', 'red', 'stop'); break;
      case 'red': if (l.t >= 1.5) this.lonely(l, 'walk', 'red', 'go'); break;
      case 'walk':
        x.asked = 0;
        if (l.t >= 6) this.lonely(l, 'clear', l.pelican ? 'flashAmber' : 'red', 'flashGo');
        break;
      case 'clear':
        if (l.t >= 5 && (x.walking === 0 || l.t > 14)) {
          if (l.pelican) this.lonely(l, 'go', 'green', 'stop');
          else this.lonely(l, 'redAmber', 'redAmber', 'stop');
        }
        break;
      case 'redAmber': if (l.t >= TIME.redAmber) this.lonely(l, 'go', 'green', 'stop'); break;
    }
  }

  private lonely(l: Lone, stage: Lone['stage'], light: Light, figure: Figure): void {
    l.stage = stage;
    l.t = 0;
    this.cross(l.crossing, light, figure);
  }

  private cross(x: Crossing, light: Light, figure: Figure, always = false): void {
    x.light = light;
    const starts = figure === 'go' && x.people !== 'go';
    x.people = figure;
    if (starts) this.onWalk?.(x);
    for (const control of x.controls) this.set(control, light, figure, always);
  }

  private set(control: number, light: Light, figure?: Figure, always = false): void {
    if (!always && figure === undefined && this.light[control] === light) return;
    this.light[control] = light;
    this.onChange?.(control, light, figure);
  }
}
