import json, sys, time
from playwright.sync_api import sync_playwright
url = sys.argv[1]
INIT = """(()=>{const P=WebGL2RenderingContext.prototype,L=[];window.__L=L;const link=P.linkProgram,src=P.shaderSource,att=P.attachShader,gp=P.getProgramParameter;
const S=new WeakMap(),A=new WeakMap();P.shaderSource=function(s,t){S.set(s,t);return src.call(this,s,t)};P.attachShader=function(p,s){(A.get(p)||A.set(p,[]).get(p)).push(s);return att.call(this,p,s)};
const R=new WeakMap();P.linkProgram=function(p){const t=(A.get(p)||[]).map(s=>S.get(s)||'').join('');const n=(t.match(/#define SHADER_NAME (.*)/)||[])[1]||(t.match(/#define SHADER_TYPE (.*)/)||[])[1]||'?';const r={n,len:t.length,t0:performance.now(),t1:0};R.set(p,r);L.push(r);return link.call(this,p)};
P.getProgramParameter=function(p,q){const v=gp.call(this,p,q);if(q===0x91B1&&v){const r=R.get(p);if(r&&!r.t1)r.t1=performance.now()}return v};})()"""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
    g = b.new_context(viewport={"width": 900, "height": 700}).new_page(); g.add_init_script(INIT)
    g.on("pageerror", lambda e: print("pageerror:", e))
    t = time.time(); g.goto(url, wait_until="commit")
    try: g.wait_for_function("window.__fp", timeout=50000); print("start after", round(time.time() - t, 1), "s")
    except Exception: print("no start in 50 s")
    L = g.evaluate("__L"); print(len(L), "programs; unfinished:", sum(1 for r in L if not r["t1"]))
    for r in sorted(L, key=lambda r: (r["t1"] or 9e9) - r["t0"], reverse=True)[:14]: print(f'{r["n"][:40]:40} source {r["len"]:7}  from {r["t0"]/1000:5.1f} s  took {((r["t1"]-r["t0"])/1000 if r["t1"] else -1):5.1f} s')
    b.close()
