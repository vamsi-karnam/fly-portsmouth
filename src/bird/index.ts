/**
 * The player: a herring gull. This class joins the simulation (sim.ts), the model (gull), the camera, the input and the
 * crosshair, and gives the other systems the `PlayerApi`.
 */
import { Box3, CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3, type Object3D } from 'three';
import type { Carrier, GameContext, GameSystem, PlayerApi, PlayerMode, SceneLead, SnatchTarget, ViewMode } from '../core/contracts';
import { BirdCamera } from './camera';
import { Crosshair } from './crosshair';
import { DebugTarget } from './debug-target';
import { Gull } from './gull';
import { clamp, clamp01, smooth } from './gull/shape';
import { BirdInput } from './input';
import { LandingRing } from './ring';
import { BirdSim } from './sim';

/** Birds from October to February have streaks on the head. Months count from 0. */
const WINTER = new Set([9, 10, 11, 0, 1]);
/** The wings lie this much further forward in the first-person view, metres, so the wrists reach the picture. */
const WING_SHIFT = 0.168;
/** Longer food is drawn this wide in the first-person view, metres. More than this hides the way ahead. */
const FOOD_WIDTH = 0.056;

export class Bird implements GameSystem, PlayerApi {
  readonly name = 'bird';
  gull!: Gull;
  private sim!: BirdSim;
  private rig!: BirdCamera;
  private input!: BirdInput;
  private aim!: Crosshair;
  private shadow!: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private ring!: LandingRing;
  private debugTarget: DebugTarget | null = null;
  private ctx!: GameContext;
  private viewMode: ViewMode = 'third';
  private started = false;
  private last = 0;
  private lastDropping = 0;
  private food: Object3D | null = null;
  private eaten = false;
  private lead: SceneLead | null = null;
  private held: Object3D | null = null;
  /** The model takes its next pose without a blend. */
  private snap = true;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly look = { yaw: 0, pitch: 0, zoom: 1 };
  private readonly work = { power: 0, tuck: 0, flare: 0 };
  private readonly flapMessage = { power: 0 };

  // The simulation exists after init. Before that, other systems see the start position.
  private readonly startPosition = new Vector3();

  // ------------------------------------------------------------------ PlayerApi

  get position(): Vector3 {
    return this.sim?.position ?? this.startPosition;
  }
  get velocity(): Vector3 {
    return this.sim.velocity;
  }
  get yaw(): number {
    return this.sim.yaw;
  }
  set yaw(v: number) {
    this.sim.yaw = this.sim.flight.yaw = v;
  }
  get pitch(): number {
    return this.sim.pitch;
  }
  set pitch(v: number) {
    this.sim.pitch = v;
  }
  get roll(): number {
    return this.sim.roll;
  }
  set roll(v: number) {
    this.sim.roll = v;
  }
  get mode(): PlayerMode {
    return this.sim.mode;
  }
  set mode(v: PlayerMode) {
    this.sim.mode = v;
  }
  get view(): ViewMode {
    return this.viewMode;
  }
  set view(v: ViewMode) {
    if (v === this.viewMode) return;
    this.viewMode = v;
    this.ctx?.events.emit('player:view', { view: v });
  }
  get speed(): number {
    return this.sim.speed;
  }
  get clearance(): number {
    return this.sim.clearance;
  }
  gaze = 0;
  get aims(): boolean {
    return this.sim.mark.on;
  }
  get airspeed(): number {
    return this.sim.mode === 'flying' ? this.sim.flight.airspeed : this.sim.velocity.length();
  }
  get lift(): number {
    return this.sim.lift;
  }
  get wingbeat(): number {
    return this.gull?.drive.mode === 'air' ? this.gull.drive.power : 0;
  }
  get target(): SnatchTarget | null {
    return this.sim.target;
  }
  get carrier(): Carrier | null {
    return this.sim.carrier;
  }
  get scene(): SceneLead | null {
    return this.lead;
  }
  set scene(lead: SceneLead | null) {
    if (lead === this.lead) return;
    this.lead = lead;
    this.input.release();
    const { sim } = this;
    if (lead) sim.hold();
    else sim.teleport(sim.position.x, sim.position.y, sim.position.z);
  }
  get load(): Object3D | null {
    return this.held;
  }
  set load(thing: Object3D | null) {
    if (this.held) this.gull.billTip.remove(this.held);
    this.held = thing;
    if (!thing) return;
    this.fit(thing);
    this.gull.billTip.add(thing);
  }
  get hungry(): boolean {
    return this.sim.hungry;
  }
  set hungry(v: boolean) {
    this.sim.hungry = v;
  }
  get lure(): SnatchTarget | null {
    return this.sim.lure;
  }
  set lure(v: SnatchTarget | null) {
    this.sim.lure = v;
  }
  bill(out: Vector3): Vector3 {
    this.gull.root.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(this.gull.billTip.matrix).applyMatrix4(this.gull.root.matrixWorld);
  }
  hop(x: number, z: number): boolean {
    return !this.lead && this.sim.jump(x, z);
  }
  launch(reason: 'input' | 'shooed' | 'shaken'): void {
    if (this.lead) return;
    this.sim.launch(reason);
  }
  teleport(x: number, y: number, z: number, yaw?: number): void {
    this.sim.teleport(x, y, z, yaw);
    this.rig.cut();
    this.snap = true;
  }
  impulse(v: Vector3): void {
    if (this.lead) return;
    this.sim.impulse(v);
  }

  // ------------------------------------------------------------------ system

  init(ctx: GameContext): void {
    this.ctx = ctx;
    this.sim = new BirdSim(ctx);
    this.gull = new Gull({ winter: WINTER.has(ctx.env.now.getMonth()), detail: ctx.quality.level === 'low' ? 'low' : 'high', seed: ctx.options.seed });
    ctx.scene.add(this.gull.root);
    this.rig = new BirdCamera(ctx.camera);
    this.input = new BirdInput(ctx.renderer.domElement, () => !ctx.paused && !this.lead);
    this.aim = new Crosshair(ctx.quality.touch, () => this.input.requestSnatch());
    this.shadow = softShadow();
    this.ring = new LandingRing();
    ctx.scene.add(this.shadow, this.ring.root);
    if (ctx.options.view) this.viewMode = ctx.options.view;
    this.rig.blend = this.viewMode === 'first' ? 1 : 0;
    if (ctx.options.debug) this.debugTarget = new DebugTarget(ctx.scene);
    if (ctx.options.at) this.rig.intro = 0;

    this.gull.onFlap = (power) => {
      if (ctx.paused) return;
      this.flapMessage.power = power;
      ctx.events.emit('player:flap', this.flapMessage);
    };
    ctx.events.on('game:pause', () => this.input.release());
    ctx.events.on('player:takeoff', ({ reason }) => {
      if (reason !== 'input') this.gull.startle();
    });
    ctx.events.on('snatch:contact', ({ target, success }) => {
      this.gull.act('snap');
      if (!success || target.kind === 'thing') return;
      this.food = target.carryMesh();
      this.eaten = false;
      if (!this.food) return;
      this.food.position.set(0, 0, 0);
      this.fit(this.food);
      this.gull.billTip.add(this.food);
    });
    ctx.events.on('snatch:end', () => this.swallow());
    this.last = performance.now();
  }

  update(dt: number, ctx: GameContext): void {
    const now = performance.now();
    const real = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!ctx.paused) this.started = true;
    const { sim, input, gull } = this;
    const perched = sim.mode === 'perched' || sim.mode === 'riding' || sim.mode === 'floating';
    const controls = input.update(real, perched, sim.afoot);

    if (this.debugTarget) {
      this.debugTarget.update(dt, ctx.world, sim.position, sim.yaw);
      sim.extra = this.debugTarget;
    }
    if (!ctx.paused) {
      if (input.takeView()) this.view = this.viewMode === 'first' ? 'third' : 'first';
      if (input.takeSquawk()) {
        ctx.events.emit('player:squawk', { at: sim.position.clone() });
        if (sim.mode !== 'swooping') gull.act(perched ? 'call' : 'squawk');
      }
      if (input.takeDropping() && now - this.lastDropping > 550) {
        this.lastDropping = now;
        const from = sim.position.clone();
        from.x -= Math.sin(sim.yaw) * 0.16;
        from.z += Math.cos(sim.yaw) * 0.16;
        from.y -= 0.06;
        ctx.events.emit('player:dropping', { from, velocity: sim.velocity.clone() });
      }
    }
    if (!this.lead) sim.update(dt, controls);
    else if (dt > 0) this.lead.move(dt);

    // On the title screen the gull is alive although the city waits.
    const animate = this.started ? dt : real;
    this.pose(animate, perched);
    const { x, y, z } = sim.position;
    gull.lamplight(ctx.env.lamps > 0.01 ? ctx.env.lamps * (ctx.world.lampLight?.(x, y, z) ?? 0) : 0, real);
    this.look.yaw = input.lookYaw;
    this.look.pitch = input.lookPitch;
    this.look.zoom = input.zoom;
    this.rig.gaze = this.gaze;
    this.rig.update(real, sim, this.viewMode, ctx.world, this.look, this.started, this.calm.matches);
    this.lead?.view(ctx.camera, real);
    this.place(ctx);
    if (this.lead) this.sim.mark.on = false;
    this.ring.update(real, sim.mark, ctx.world, ctx.camera, this.calm.matches);
    const swooping = sim.mode === 'swooping';
    this.aim.update(ctx.paused ? null : swooping ? sim.swoop.target : sim.target, swooping, ctx.camera, real);
  }

  /** Tells the model what the bird does. */
  private pose(dt: number, perched: boolean): void {
    const { sim, gull, lead } = this;
    const f = sim.flight;
    const d = gull.drive;
    if (lead) {
      const { body } = lead;
      sim.clearance = body.height;
      sim.walk = body.walk;
    }
    d.mode = !perched ? 'air' : sim.mode === 'floating' ? 'water' : 'ground';
    d.speed = f.airspeed;
    d.climb = sim.velocity.y;
    d.pitch = sim.pitch;
    d.roll = sim.roll;
    d.yawRate = sim.yawRate;
    d.gust = clamp01(this.ctx.env.gust / 20);
    d.walk = sim.walk;
    d.turn = sim.turnRate;
    d.headwind = sim.headwind;
    d.soar = f.soar;
    if (sim.mode === 'swooping' || sim.mode === 'returning') {
      sim.swoop.shape(this.work);
      d.power = this.work.power;
      d.tuck = this.work.tuck;
      d.flare = this.work.flare;
      d.speed = sim.velocity.length();
      d.soar = 0;
      // The gulp comes when the bird is safely on its way up.
      if (sim.carrying && !this.eaten && sim.swoop.phase === 'climb') {
        if (sim.swoop.s > 0.42 && !gull.busy) gull.act('eat');
        if (sim.swoop.s > 0.72) this.swallow();
      }
    } else if (sim.landing > 0) {
      d.flare = smooth(0.12, 0.6, sim.landing);
      d.power = 0.35 + 0.45 * smooth(0.2, 0.6, sim.landing);
      d.tuck = d.soar = 0;
    } else if (lead) {
      if (lead.body.air) d.mode = 'air';
      d.speed = 5;
      d.climb = d.tuck = d.soar = 0;
      d.power = lead.body.power;
      d.flare = lead.body.flare;
      if (lead.act) gull.act(lead.act);
      lead.act = null;
    } else {
      d.power = f.power;
      d.tuck = f.tuck;
      d.flare = f.hover * 0.62;
    }
    const first = this.viewMode === 'first';
    const share = first ? 0 : 1;
    gull.gazeYaw = perched ? clamp(this.input.lookYaw, -1.2, 1.2) * share * 0.6 : 0;
    gull.gazePitch = 0;
    if (lead) {
      gull.gazeYaw = lead.body.gazeYaw;
      gull.gazePitch = lead.body.gazePitch;
    }
    if (this.snap) gull.snap();
    this.snap = false;
    gull.update(dt, perched && !first && !lead);
  }

  /** Puts the model and its shadow into the scene, for the view that is active. */
  private place(ctx: GameContext): void {
    const { sim, gull, rig } = this;
    // A scene shows the gull from outside, whatever view the player has.
    const first = rig.blend > 0.86 && !this.lead;
    gull.setFirstPerson(first, rig.wide, WING_SHIFT, 0.009 * smooth(1, 0.5, ctx.camera.aspect));
    gull.mesh.castShadow = !first;
    if (first) {
      gull.hangOn(ctx.camera.position, rig.headTurn);
    } else {
      gull.root.rotation.set(sim.pitch, -sim.yaw, -sim.roll, 'YXZ');
      gull.root.position.copy(sim.position);
    }

    // A soft patch of shade shows the height above the ground where no real shadow does it.
    const height = sim.clearance;
    const strength = (ctx.quality.shadows && !first ? 0 : 0.42) * smooth(26, 1, height) * (0.35 + 0.65 * ctx.env.daylight);
    this.shadow.visible = strength > 0.01 && sim.mode !== 'floating' && sim.mode !== 'riding';
    if (this.shadow.visible) {
      const perched = sim.mode === 'perched';
      this.shadow.position.set(sim.position.x, sim.position.y - (perched ? 0.16 : height) + 0.035, sim.position.z);
      this.shadow.rotation.y = -sim.yaw;
      const size = 1 + height * 0.05;
      this.shadow.scale.set((perched ? 0.35 : 1) * size, 1, size);
      this.shadow.material.opacity = strength;
    }
  }

  /** Long things are drawn smaller in the first-person view. */
  private fit(thing: Object3D): void {
    const { x, y, z } = new Box3().setFromObject(thing).getSize(new Vector3());
    this.gull.foodFit = Math.min(1, FOOD_WIDTH / Math.max(x, y, z, 0.001));
  }

  private swallow(): void {
    this.eaten = true;
    if (!this.food) return;
    this.gull.billTip.remove(this.food);
    this.food = null;
  }
}

function softShadow(): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(8,12,18,1)');
  g.addColorStop(0.45, 'rgba(8,12,18,0.55)');
  g.addColorStop(1, 'rgba(8,12,18,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  const mesh = new Mesh(
    new PlaneGeometry(1.3, 0.55).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  mesh.name = 'gull-shadow';
  mesh.renderOrder = 2;
  return mesh;
}
