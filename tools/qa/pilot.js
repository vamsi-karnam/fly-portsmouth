/**
 * A pilot for play_check.py. It flies the gull with the keys only, as a player does, so a ring or a poster that it reaches can
 * be reached by a person. `goal()` gives a point { x, y, z } and how to fly there, or null for "hands off".
 */
(() => {
  const { ctx, systems } = window.__fp;
  const player = ctx.player;
  const by = (name) => systems.find((s) => s.name === name);
  const { ui } = by('screens');
  const held = {};
  const key = (code, on) => {
    if (!!held[code] === on) return;
    held[code] = on;
    window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true, cancelable: true }));
  };
  const free = () => Object.keys(held).forEach((k) => key(k, false));
  const tap = (code) => (key(code, true), key(code, false));
  const pilot = { ui, key, tap, free, goal: null, each: null, times: 1, all: false, seconds: 0 };
  window.__pilot = pilot;

  let lastYaw = player.yaw;
  /** One look at the goal, and the keys for it. */
  const fly = (dt) => {
    pilot.seconds += dt;
    pilot.each?.(dt);
    const g = pilot.goal?.();
    if (!g) return free();
    const p = player.position;
    const dx = g.x - p.x, dz = g.z - p.z, far = Math.hypot(dx, dz);
    if (player.mode === 'perched' || player.mode === 'riding' || player.mode === 'floating') return void key('KeyW', !g.stay);
    const want = Math.atan2(dx, -dz);
    const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
    // The gull goes on turning for a moment when the key is up, so the pilot lets go early.
    const rate = wrap(player.yaw - lastYaw) / dt;
    lastYaw = player.yaw;
    const turn = wrap(want - player.yaw);
    const soon = turn - rate * 0.3;
    key('KeyD', soon > 0.03);
    key('KeyA', soon < -0.03);
    // The climb that brings the gull to the height of the goal when it gets there.
    const speed = Math.max(5, player.airspeed || 0);
    const need = g.level ? (g.y - p.y) * 1.2 : ((g.y - p.y) / Math.max(12, far)) * speed * 1.4;
    const rise = need - player.velocity.y;
    key('ArrowDown', rise > 0.6 && !g.drop);
    key('ArrowUp', rise < -0.6 || !!g.drop);
    // A sharp turn needs less speed.
    const slow = g.brake || (Math.abs(turn) > 0.6 && far < 120);
    key('KeyS', !!slow && speed > (g.speed ?? 8));
    key('KeyW', !slow);
    key('ShiftLeft', !!g.burst && !slow && Math.abs(turn) < 0.15 && far > 45);
  };

  // The game steps more than once for each picture, so a race takes a few seconds.
  const last = systems[systems.length - 1];
  const update = last.update.bind(last);
  last.update = (dt, c) => {
    update(dt, c);
    if (dt <= 0) return;
    const step = Math.min(dt, 1 / 40);
    fly(step);
    for (let i = 1; i < pilot.times; i++) {
      ctx.time += step;
      if (pilot.all) by('life').update(step, ctx);
      by('bird').update(step, ctx);
      ui.challenges.update(step);
      fly(step);
    }
  };

  /** Flies the rings of a race. Notes each ring that the game does not show, or shows at another place than the arrow. */
  pilot.race = (id, burst) => {
    const { c } = ui.challenges.starts.find((s) => s.c.id === id);
    const out = (pilot.out = { id, done: false, faults: [], misses: 0 });
    let ring = -1, seen = 0, away = false;
    ui.challenges.play(c);
    pilot.seconds = 0;
    pilot.each = (dt) => {
      const { run } = ui.challenges;
      if (run) {
        out.count = run.count;
        out.time = run.time;
        if (run.count !== ring) {
          ring = run.count;
          seen = 0;
          const want = c.rings[ring], hoop = ui.challenges.hoops[0].root, arrow = ui.hud.guide;
          if (want && (!hoop.visible || Math.hypot(hoop.position.x - want[0], hoop.position.z - want[1]) > 0.1)) out.faults.push(`ring ${ring + 1} is not in the world`);
          if (want && (!arrow || Math.hypot(arrow.x - want[0], arrow.z - want[1]) > 0.1)) out.faults.push(`no arrow to ring ${ring + 1}`);
          const floor = want && ctx.world.surface(want[0], want[1], 400).y;
          if (want && floor > want[2] - want[3] * 0.4 && !(floor > want[2] + want[3])) out.faults.push(`something solid stands in ring ${ring + 1}: ${floor.toFixed(1)} m`);
        }
        seen += dt;
        if (seen > 45) (out.faults.push(`ring ${ring + 1} was not reached in 45 s`), (out.done = true));
      } else if (ring >= 0 || pilot.seconds > 40) {
        out.done = true;
        out.card = document.querySelector('.result-card.on')?.innerText.replace(/\s+/g, ' ') ?? null;
        if (ring < 0) out.faults.push('the start ring did not start the challenge');
      }
      if (out.done) (free(), (pilot.goal = pilot.each = null));
    };
    pilot.goal = () => {
      const { run } = ui.challenges;
      const list = c.rings, i = run ? run.count : -1;
      const s = i < 0 ? c.start : list[i];
      if (!s) return null;
      const p = player.position, far = Math.hypot(s[0] - p.x, s[1] - p.z);
      const h = run ? run.heading(i) : ui.challenges.starts.find((q) => q.c === c).yaw;
      const nx = Math.sin(h), nz = -Math.cos(h), side = (p.x - s[0]) * nx + (p.z - s[1]) * nz;
      // Behind the ring: fly away from it first, then come back.
      if (side > 2 && far < 60 && !away) (away = true), out.misses++, (out.missed ??= []).push([i + 1, +(p.y - s[2]).toFixed(1), +((p.x - s[0]) * nz * -1 + (p.z - s[1]) * nx).toFixed(1), +player.airspeed.toFixed(0)]);
      if (side < -45 || far > 90) away = false;
      if (away) return { x: s[0] - nx * 70, y: s[2], z: s[1] - nz * 70, burst: false };
      // Aim before the ring while it is far, so that the gull comes in straight.
      const lead = Math.min(45, Math.max(0, far - 10) * 0.5);
      return { x: s[0] - nx * lead, y: s[2], z: s[1] - nz * lead, burst };
    };
  };

  /** Stays low over the water to the end of the attempt. */
  pilot.skim = () => {
    const { c } = ui.challenges.starts.find((s) => s.c.id === 'skim');
    const out = (pilot.out = { id: 'skim', done: false, faults: [], best: 0 });
    const way = [[1100, 1900], [1500, 2080], [1900, 2050], [2300, 2010], [2800, 2050], [3300, 1900]];
    let i = 0, ran = false;
    ui.challenges.play(c);
    pilot.seconds = 0;
    pilot.each = () => {
      const { run } = ui.challenges;
      if (run) (ran = true), (out.best = run.best), (out.time = run.time);
      else if (ran || pilot.seconds > 40) {
        if (!ran) out.faults.push('the start ring did not start the challenge');
        out.done = true;
        out.card = document.querySelector('.result-card.on')?.innerText.replace(/\s+/g, ' ') ?? null;
        pilot.goal = pilot.each = null;
        free();
      }
    };
    pilot.goal = () => {
      if (!ui.challenges.run) return { x: c.start[0], y: c.start[2], z: c.start[1] };
      if (Math.hypot(way[i][0] - player.position.x, way[i][1] - player.position.z) < 60) i = (i + 1) % way.length;
      return { x: way[i][0], y: ctx.world.surface(player.position.x, player.position.z).y + 1.25, z: way[i][1], level: true };
    };
  };

  /** Follows the arrow to the snacks and presses X when the game marks one. */
  pilot.snatch = () => {
    const { c } = ui.challenges.starts.find((s) => s.c.id === 'chips');
    const out = (pilot.out = { id: 'chips', done: false, faults: [], count: 0, taken: [] });
    const at = player.position.clone();
    let ran = false, wait = 0, blind = 0;
    ui.challenges.play(c);
    pilot.seconds = 0;
    pilot.each = (dt) => {
      const { run } = ui.challenges;
      wait -= dt;
      if (run) {
        ran = true;
        if (run.count !== out.count) out.taken.push(+run.time.toFixed(1));
        out.count = run.count;
        out.time = run.time;
        blind = !ui.hud.guide && !player.target && player.mode === 'flying' ? blind + dt : 0;
        if (blind > 1.5) (out.faults.push(`no arrow and no mark at ${run.time.toFixed(0)} s`), (blind = -1e9));
        if (player.target && player.mode === 'flying' && wait <= 0) (tap('KeyX'), (wait = 0.6));
      } else if (ran || pilot.seconds > 40) {
        if (!ran) out.faults.push('the start ring did not start the challenge');
        out.done = true;
        out.card = document.querySelector('.result-card.on')?.innerText.replace(/\s+/g, ' ') ?? null;
        pilot.goal = pilot.each = null;
        free();
      }
    };
    pilot.goal = () => {
      if (!ui.challenges.run) return { x: c.start[0], y: c.start[2], z: c.start[1] };
      const g = ui.hud.guide;
      if (player.target?.position(at)) return { x: at.x, y: at.y + 3, z: at.z };
      return g ? { x: g.x, y: g.y + 5, z: g.z } : { x: c.towards[0], y: 12, z: c.towards[1] };
    };
  };

  /** Lands on a moving vehicle and stays for as long as the attempt goes. */
  pilot.ride = (seconds) => {
    const { c } = ui.challenges.starts.find((s) => s.c.id === 'joyride');
    const out = (pilot.out = { id: 'joyride', done: false, faults: [], best: 0, on: null });
    let ran = false, prey = null, chase = 0, most = 0;
    ui.challenges.play(c);
    pilot.seconds = 0;
    pilot.each = (dt) => {
      const { run } = ui.challenges;
      if (run) {
        ran = true;
        out.best = run.best;
        out.time = run.time;
        if (player.carrier) out.on = player.carrier.kind;
        most = Math.max(most, ctx.life.vehicles?.length ?? 0);
        out.vehicles = most;
        if (run.best > seconds) ui.challenges.finish(run);
      } else if (ran || pilot.seconds > 40) {
        if (!ran) out.faults.push('the start ring did not start the challenge');
        out.done = true;
        out.card = document.querySelector('.result-card.on')?.innerText.replace(/\s+/g, ' ') ?? null;
        pilot.goal = pilot.each = null;
        free();
      }
      chase -= dt;
    };
    pilot.goal = () => {
      if (!ui.challenges.run) return { x: c.start[0], y: c.start[2], z: c.start[1] };
      const p = player.position;
      if (player.mode === 'riding') return { x: p.x, y: p.y, z: p.z, stay: true };
      const far = (v) => Math.hypot(v.pose.x - p.x, v.pose.z - p.z);
      const all = [...(ctx.life.vehicles ?? [])];
      if (!prey || chase <= 0 || !all.includes(prey)) {
        // One that goes the same way and is not beside the gull is the easiest.
        const cost = (v) => far(v) + (Math.cos((v.pose.yaw ?? 0) - player.yaw) < 0.5 ? 150 : 0);
        prey = all.filter((v) => far(v) < 400).sort((a, b) => cost(a) - cost(b))[0] ?? null;
        chase = 14;
      }
      if (!prey) return { x: c.towards[0], y: 14, z: c.towards[1] };
      const d = far(prey), ahead = Math.min(1, d / 18);
      const yaw = prey.pose.yaw ?? 0, v = prey.speed ?? 6;
      const x = prey.pose.x + Math.sin(yaw) * v * ahead, z = prey.pose.z - Math.cos(yaw) * v * ahead;
      // Close above the roof the brake stays on: that is how the gull steps onto a vehicle.
      return { x, y: prey.pose.y + (d < 14 ? 2.6 : 7), z, brake: d < 26, speed: d < 9 ? 0 : Math.max(5, v + 1.5), drop: d < 9 && p.y - prey.pose.y < 9 };
    };
  };
})();
