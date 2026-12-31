"""Plays the finished game in Chrome and says what is missing: rings, objectives, medals, postcards, posters, panels,
settings that are not kept, a gamepad or a touch that does nothing.

    python tools/qa/play_check.py races|streaks|snacks|cards|posters|panels|settings|pads --url http://127.0.0.1:4317/ [--part 1/4] [--time 2026-06-15T13:00] [--weather clear] [--level low]

A pilot flies with the keys only (tools/qa/pilot.js). The way to the landmarks comes from the map. Each part runs
for about a minute; give long lists in parts. Do not put a hard time limit around it: when the browser is stopped from outside,
Chrome says that the page crashed. The exit code is 1 when something is missing.
"""
import argparse, base64, json, re, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).parent
UI = "__fp.systems.find(s=>s.name==='screens').ui"
p = argparse.ArgumentParser()
p.add_argument("what", choices=["races", "streaks", "snacks", "cards", "posters", "panels", "settings", "pads"])
p.add_argument("--url", default="http://127.0.0.1:4317/")
p.add_argument("--part", default="1/1")
p.add_argument("--time", default="2026-06-15T13:00")
p.add_argument("--weather", default="clear")
p.add_argument("--level", default="low")
p.add_argument("--size", default="1000x560")
p.add_argument("--extra", default="")
p.add_argument("--only", default="", help="names of challenges, landmarks or posters, with commas between them")
p.add_argument("--turn", type=int, default=0, help="0 to 11: the gull comes to the landmarks from another side")
p.add_argument("--keep", default="", help="folder for the pictures of the postcards")
a = p.parse_args()
SMALL = "['nelson-statue','dickens-statue']"
faults: list[str] = []


def fault(text: str) -> None:
    faults.append(text)
    print("  FAULT", text, flush=True)


def mine(things: list) -> list:
    n, m = map(int, a.part.split("/"))
    only = [o for o in a.only.split(",") if o]
    return [t for t in things[n - 1::m] if not only or (t["id"] if isinstance(t, dict) else t) in only]


def catalogue() -> list[dict]:
    text = (HERE / "../../src/landmarks/catalogue.ts").read_text(encoding="utf8")
    return [{"id": i, "name": n.replace("\\'", "'")} for i, n in re.findall(r"id: '([\w-]+)',\s*name: '((?:[^'\\]|\\.)+)'", text)]


def posters() -> list[dict]:
    text = (HERE / "../../src/ui/poster-rule.ts").read_text(encoding="utf8")
    return [{"id": i, "x": float(x), "z": float(z), "yaw": float(y)} for i, x, z, y in re.findall(r"\{ id: '([\w-]+)', x: ([\d.-]+), z: ([\d.-]+), yaw: ([\d.-]+), kind", text)]


def races(g) -> None:
    for name in mine(["thread", "tour", "piers"]):
        g.evaluate("([id])=>{__pilot.times=8;__pilot.race(id,true)}", [name])
        g.wait_for_function("()=>__pilot.out.done", timeout=90000)
        o = g.evaluate("()=>__pilot.out")
        print(name, json.dumps(o), flush=True)
        for f in o["faults"]: fault(f"{name}: {f}")
        if not o.get("card") or "medal" not in o["card"]: fault(f"{name}: no medal, the card says {o.get('card')}")
        # "Again" starts the same challenge, and the cross stops it.
        again = g.locator(".result-card.on button", has_text="Again")
        if again.count():
            again.click()
            if not g.evaluate(f"()=>{UI}.challenges.armed?.id === '{name}'"): fault(f"{name}: 'Again' does not start it")
            g.evaluate(f"()=>{UI}.challenges.stop()")
            if g.evaluate(f"()=>{UI}.challenges.active"): fault(f"{name}: it cannot be stopped")


def streaks(g) -> None:
    for name in mine(["skim", "joyride"]):
        g.evaluate("()=>{__pilot.times=8;__pilot.skim()}" if name == "skim" else "()=>{__pilot.times=2;__pilot.all=true;__pilot.ride(12)}")
        try: g.wait_for_function("()=>__pilot.out.done", timeout=100000)
        except Exception: fault(f"{name}: it did not end")
        o = g.evaluate("()=>__pilot.out")
        print(name, json.dumps(o), flush=True)
        for f in o["faults"]: fault(f"{name}: {f}")
        if not o.get("card") or "medal" not in o["card"]: fault(f"{name}: no medal, the card says {o.get('card')}")


def snacks(g) -> None:
    g.evaluate("()=>{__pilot.times=2;__pilot.all=true;__pilot.snatch()}")
    try: g.wait_for_function("()=>__pilot.out.done", timeout=100000)
    except Exception: fault("chips: it did not end")
    o = g.evaluate("()=>__pilot.out")
    print("chips", json.dumps(o), flush=True)
    for f in o["faults"]: fault(f"chips: {f}")
    if not o.get("card") or "medal" not in o["card"]: fault(f"chips: no medal, the card says {o.get('card')}")


def cards(g) -> None:
    """As a player does it: the map, a search for the name, "Show the way", and then along the arrow until the postcard comes."""
    for n, l in enumerate(mine(catalogue())):
        if g.evaluate(f"(id)=>id in {UI}.store.progress.postcards", l["id"]):
            print(l["id"], "found on the way", flush=True)
            continue
        g.evaluate(f"()=>{{__pilot.goal=__pilot.each=null;__fp.ctx.player.teleport(1500,90,-1500,0);{UI}.panels.open('map')}}")
        g.locator(".map-search").fill(l["name"])
        row = g.locator(".map-list .map-row").first
        if not row.count():
            fault(f"{l['id']}: the map does not find '{l['name']}'")
            g.keyboard.press("Escape"); g.keyboard.press("Escape")
            continue
        said = row.inner_text().replace("\n", " ")
        row.click()
        g.get_by_role("button", name="Show the way").click(timeout=8000)
        near = g.evaluate(f"""([id,n])=>{{const u={UI},c=__fp.ctx,m=u.hud.marker,w=c.world,p=c.player;if(!m)return null;
          u.postcards.__small={SMALL};u.postcards.hide();u.postcards.rest=0;window.__card={{closest:1e9}};let t=0;
          // From another side for each place, inside the city. A statue is small, so the gull starts nearer and lower.
          const small=w.surface(m.x,m.z).y<30&&(u.postcards.__small?.includes(id)??false);const start=small?110:320;
          const way=[...Array(12).keys()].map(i=>(i+n*5)%12*Math.PI/6).find(a=>w.boundaryDistance(m.x+Math.sin(a)*start,m.z-Math.cos(a)*start)>80)??[...Array(24).keys()].map(i=>i*Math.PI/12).sort((a,b)=>w.boundaryDistance(m.x+Math.sin(b)*400,m.z-Math.cos(b)*400)-w.boundaryDistance(m.x+Math.sin(a)*400,m.z-Math.cos(a)*400))[0];
          const x=m.x+Math.sin(way)*start,z=m.z-Math.cos(way)*start,high=small?w.surface(m.x,m.z).y+14:Math.min(120,Math.max(w.surface(m.x,m.z).y+12,w.surface(x,z).y+25,35));
          const off=w.boundaryDistance(x,z)<80;
          if(off){{const back=-w.boundaryDistance(m.x,m.z)+150;p.teleport(m.x+Math.sin(way)*back,high,m.z-Math.cos(way)*back,way+Math.PI)}}else p.teleport(x,high,z,way+Math.PI);
          __pilot.all=false;__pilot.times=2;
          __pilot.each=(dt)=>{{t+=dt;const d=Math.hypot(p.position.x-m.x,p.position.z-m.z);__card.closest=Math.min(__card.closest,d);__card.now=d;
            if(id in u.store.progress.postcards&&!__card.at){{__card.at=[p.position.x,p.position.y,p.position.z].map(v=>Math.round(v));__card.from=d;__card.seconds=t;__pilot.goal=null}}}};
          // Past the place and back again on another line, as somebody does who looks for it: a wall can hide it from one side, or stand in the way.
          let side=-1,line=way,up=0;__pilot.goal=()=>{{if(p.speed<4)up=30;const x=m.x+Math.sin(line)*(small?80:170)*side,z=m.z-Math.cos(line)*(small?80:170)*side;if(Math.hypot(x-p.position.x,z-p.position.z)<25){{side=-side;up=0;if(!off)line+=small?-0.9:0.9}}return {{x,y:high+up,z}}}};return m.label}}""", [l["id"], n + a.turn])
        if near is None: fault(f"{l['id']}: 'Show the way' sets no arrow"); continue
        try:
            g.wait_for_function("()=>__card.at", timeout=35000)
            time.sleep(0.25)
            o = g.evaluate(f"(id)=>({{...__card,picture:({UI}.store.picture(id)||'').length,shown:document.querySelector('.new-card')?.innerText.replace(/\\s+/g,' ').slice(0,60)}})", l["id"])
            print(l["id"], f"{o['seconds']:.1f} s, {o['from']:.0f} m away", o["at"], o["picture"], "|", near, "|", o["shown"], flush=True)
            if a.keep:
                Path(a.keep).mkdir(parents=True, exist_ok=True)
                (Path(a.keep) / f"{l['id']}.jpg").write_bytes(base64.b64decode(g.evaluate(f"(id)=>{UI}.store.picture(id)", l["id"]).split(",")[1]))
            if o["picture"] < 2000: fault(f"{l['id']}: the postcard has no picture")
            if l["name"][:10].lower() not in (o["shown"] or "").lower(): fault(f"{l['id']}: the card shows '{o['shown']}'")
        except Exception:
            o = g.evaluate("()=>[...['x','y','z'].map(k=>Math.round(__fp.ctx.player.position[k])),__fp.ctx.player.mode,__card.closest,__card.now]")
            fault(f"{l['id']}: no postcard along the arrow in 35 s (map row: {said}; the gull: {o})")


def walls(g) -> None:
    """The gull comes from the front, 45 m away, and flies up to each poster."""
    for q in mine(posters()):
        g.evaluate(f"""([q])=>{{const u={UI},c=__fp.ctx;u.posters.hide();const nx=Math.sin(q.yaw),nz=-Math.cos(q.yaw);
          const spot=[...u.posters.spots].find(([w])=>w.id===q.id)[1];
          let d=45;for(;d>14;d-=3){{let ok=true;for(let i=3;i<d;i+=2)if(c.world.surface(q.x+nx*i,q.z+nz*i).y>spot.y+2)ok=false;if(ok)break}}
          c.player.teleport(q.x+nx*d,spot.y+2.5,q.z+nz*d,Math.atan2(-nx,nz));window.__post={{from:d,near:99}};const t0=performance.now();
          __pilot.times=1;__pilot.all=false;
          __pilot.each=()=>{{const p=c.player.position,m=Math.hypot(p.x-q.x,p.z-q.z);__post.near=Math.min(__post.near,m);if(u.store.progress.posters.includes(q.id)&&!__post.at)__post.at=m,__post.seconds=(performance.now()-t0)/1000,__pilot.goal=null}};
          __pilot.goal=()=>({{x:q.x+nx*3,y:spot.y+.6,z:q.z+nz*3,brake:true,speed:6}})}}""", [q])
        try:
            g.wait_for_function("()=>__post.at", timeout=20000)
            o = g.evaluate("()=>({...__post,card:document.querySelector('.poster-card.on,.result-card.on')?.innerText.replace(/\\s+/g,' ').slice(0,70)})")
            print(q["id"], json.dumps(o), flush=True)
        except Exception:
            fault(f"poster {q['id']}: not found after 20 s in front of it ({g.evaluate('()=>JSON.stringify(__post)')})")


def panels(g) -> None:
    """Opens and closes each panel with the keys and the buttons, and looks for empty ones."""
    for name in mine(["menu", "map", "help", "postcards", "challenges", "sources"]):
        g.evaluate(f"(n)=>void {UI}.panels.open(n)", name)
        try: g.wait_for_function(f"()=>document.querySelector('dialog[open]') && {UI}.panels.current === '{name}'", timeout=8000)
        except Exception: pass
        time.sleep(0.4)
        o = g.evaluate("()=>{const d=document.querySelector('dialog[open]');return d?{title:d.querySelector('h2')?.textContent,text:d.innerText.length,focus:d.contains(document.activeElement),wide:d.scrollWidth-d.clientWidth}:null}")
        print(name, json.dumps(o), flush=True)
        if not o: fault(f"panel {name}: does not open"); continue
        if o["text"] < 20: fault(f"panel {name}: is empty")
        if not o["focus"]: fault(f"panel {name}: the focus is not in it")
        for _ in range(3):
            if g.evaluate(f"()=>{UI}.panels.current") is None: break
            g.keyboard.press("Escape"); time.sleep(0.3)
        if g.evaluate(f"()=>{UI}.panels.current") is not None: fault(f"panel {name}: Escape does not close it")


def settings(g) -> None:
    """Each switch in the menu works with a click, and the settings and the finds are still there after a new start."""
    g.evaluate(f"()=>{{{UI}.store.progress.postcards.guildhall='2026-06-15';{UI}.panels.open('menu')}}")
    g.wait_for_selector("dialog[open] .setting")
    before = g.evaluate(f"()=>({{...{UI}.store.settings}})")
    boxes = g.locator("dialog[open] .setting input[type=checkbox]:visible")
    for i in range(boxes.count()): boxes.nth(i).click()
    g.locator("dialog[open] .choice label", has_text="Medium").click()
    g.locator("dialog[open] input[type=range]").first.press("ArrowLeft")
    after = g.evaluate(f"()=>({{...{UI}.store.settings}})")
    same = [k for k in before if before[k] == after[k]]
    print("changed", [k for k in before if k not in same], "not changed", same, flush=True)
    for k in same:
        if k != "distance": fault(f"setting {k}: nothing changes it")
    time.sleep(1)
    g.keyboard.press("Escape")
    time.sleep(1)
    g.reload()
    g.wait_for_function("window.__fp && window.__fp.ctx.world.ready", timeout=60000)
    again = g.evaluate(f"()=>({{...{UI}.store.settings}})")
    for k in after:
        if again[k] != after[k]: fault(f"setting {k}: {after[k]} became {again[k]} after a new start")
    if not g.evaluate(f"()=>'guildhall' in {UI}.store.progress.postcards"): fault("the postcard is gone after a new start")


def pads(g) -> None:
    """A gamepad: take off, fly, turn, burst, snatch, brake, menu. And touch: tap, hold and drag, two fingers."""
    state = "()=>{const p=__fp.ctx.player;return{mode:p.mode,speed:p.airspeed,yaw:p.yaw,y:p.position.y}}"
    g.evaluate("""()=>{const button=()=>({pressed:false,value:0,touched:false});window.__pad={id:'test',index:0,connected:true,mapping:'standard',timestamp:1,axes:[0,0,0,0],buttons:Array.from({length:17},button)};
      navigator.getGamepads=()=>[__pad,null,null,null];const e=new Event('gamepadconnected');e.gamepad=__pad;dispatchEvent(e);
      window.__push=(i,v)=>{__pad.timestamp++;__pad.buttons[i]={pressed:v>.1,value:v,touched:v>.1}};window.__stick=(i,v)=>{__pad.timestamp++;__pad.axes[i]=v}}""")
    g.evaluate("()=>__push(7,1)"); time.sleep(3)
    s = g.evaluate(state)
    if s["mode"] != "flying" or s["speed"] < 5: fault(f"gamepad: the right trigger does not fly: {s}")
    g.evaluate("()=>__stick(0,1)"); time.sleep(1.2); t = g.evaluate(state); g.evaluate("()=>__stick(0,0)")
    if abs(t["yaw"] - s["yaw"]) < 0.2: fault("gamepad: the left stick does not turn")
    g.evaluate("()=>__stick(1,1)"); time.sleep(1.2); u = g.evaluate(state); g.evaluate("()=>__stick(1,0)")
    if u["y"] <= t["y"]: fault(f"gamepad: pulling the stick does not climb: {t['y']:.0f} to {u['y']:.0f} m")
    g.evaluate("()=>__push(7,0)"); g.evaluate("()=>__push(9,1)"); time.sleep(0.6); g.evaluate("()=>__push(9,0)"); time.sleep(1.5)
    if g.evaluate(f"()=>{UI}.panels.current") != "menu": fault("gamepad: Start does not open the menu")
    g.keyboard.press("Escape")
    print("gamepad", json.dumps([s, t, u]), flush=True)
    g.evaluate("()=>{navigator.getGamepads=()=>[null,null,null,null]}")
    time.sleep(0.5)
    c = g.context.new_cdp_session(g)
    touch = lambda kind, *points: c.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(points)]})
    w, h = g.viewport_size["width"], g.viewport_size["height"]
    x, y = w * 0.5, h * 0.6
    s = g.evaluate(state)
    touch("touchStart", (x, y)); time.sleep(0.4)
    for i in range(12): touch("touchMove", (x + i * 9, y)); time.sleep(0.05)
    time.sleep(1.5); t = g.evaluate(state)
    if abs(t["yaw"] - s["yaw"]) < 0.2: fault("touch: a drag to the right does not turn")
    for i in range(12): touch("touchMove", (x, y - i * 9)); time.sleep(0.05)
    time.sleep(1.5); u = g.evaluate(state)
    if u["y"] <= t["y"]: fault(f"touch: a drag up does not climb: {t['y']:.0f} to {u['y']:.0f} m")
    touch("touchStart", (x, y), (x - 120, y)); time.sleep(2.5); v = g.evaluate(state)
    if v["speed"] >= u["speed"]: fault(f"touch: a second finger does not brake: {u['speed']:.1f} to {v['speed']:.1f} m/s")
    touch("touchEnd")
    print("touch", json.dumps([s, t, u, v]), flush=True)


with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio", "--autoplay-policy=no-user-gesture-required"])
    w, h = map(int, a.size.split("x"))
    g = b.new_page(viewport={"width": w, "height": h}, bypass_csp=True, has_touch=a.what == "pads")
    log: list[str] = []
    g.on("console", lambda m: log.append(m.text[:200]) if m.type in ("error", "warning") else None)
    g.on("pageerror", lambda e: log.append("pageerror " + str(e)[:200]))
    g.on("crash", lambda *_: fault("the page crashed"))
    empty = "" if a.what in ("streaks", "snacks") else "&empty=1"
    g.goto(f"{a.url}?autostart=1&debug=1&seed=7&tide=1&wind=2,-1&quality={a.level}&time={a.time}&weather={a.weather}{empty}{a.extra}", wait_until="commit")
    g.wait_for_function("window.__fp && window.__fp.ctx.world.ready", timeout=60000)
    time.sleep(1.5)
    g.evaluate((HERE / "pilot.js").read_text(encoding="utf8") + "; 1")
    {"races": races, "streaks": streaks, "snacks": snacks, "cards": cards, "posters": walls, "panels": panels, "settings": settings, "pads": pads}[a.what](g)
    for line in dict.fromkeys(log): fault(f"console: {line}")
    try: b.close()
    except Exception: pass
print(f"{a.what} {a.part}: {len(faults)} fault(s)")
sys.exit(1 if faults else 0)
