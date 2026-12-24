#!/usr/bin/env python3
"""leeda's web UI server: serves web/ and runs `bin/leeda` on the design the
page sends. Standard library only; listens on 127.0.0.1.

  python3 web/serve.py [--port 8137] [--open]

POST /api/run  {"cmd": "sim", "source": "...", "name": "counter", "opts": {...}}
  -> {"code": 0, "out": "...", "err": "...", "files": {"wave.vcd": "...", ...}, "secs": 1.2}
GET  /api/examples -> [{"name": "counter", "text": "..."}]
"""
import base64
import json
import os
import re
import subprocess
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOME = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(HOME, "web")
WORK = os.path.join(HOME, "build", "web")
LEEDA = os.path.join(HOME, "bin", "leeda")
TOKEN = re.compile(r"^[A-Za-z0-9_.-]{1,64}$")
RUN_LOCK = threading.Lock()  # one design run at a time (memory)
TIMEOUT = 600

STATIC = {"/": "index.html", "/index.html": "index.html", "/app.js": "app.js",
          "/wave.js": "wave.js", "/style.css": "style.css"}
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8"}

# Output files each command writes (relative to the work directory), and the
# options it accepts from the page.
OUTPUTS = {
    "check": ([], []),
    "list": ([], []),
    "sim": (["--vcd", "wave.vcd"], ["test", "top"]),
    "verilog": (["-o", "design.v"], ["top"]),
    "synth": (["-o", "netlist.json", "--verilog", "netlist.v"], ["top"]),
    "gatesim": ([], ["test", "arch"]),
    "equiv": ([], ["top", "arch", "method"]),
    "fpga": (["-o", "ice40.json", "--asc", "design.asc", "--bin", "design.bin"],
             ["top", "device", "package", "area"]),
    "asic": (["-o", "sky130.v", "--sta"], ["top"]),
    "formal": ([], ["top"]),
}
FILES = ["wave.vcd", "design.v", "netlist.json", "netlist.v", "ice40.json", "design.asc", "design.bin", "sky130.v"]


def examples():
    d = os.path.join(HOME, "examples")
    out = []
    for f in sorted(os.listdir(d)):
        if f.endswith(".lee"):
            with open(os.path.join(d, f), encoding="utf-8") as h:
                out.append({"name": f[:-4], "text": h.read()})
    return out


def build_args(cmd, opts, work, design):
    fixed, allowed = OUTPUTS[cmd]
    args = [cmd]
    if cmd == "gatesim" and opts.get("arch") in ("ice40", "sky130"):
        args.append(opts["arch"])
    i = 0
    while i < len(fixed):
        # an option with a file in the work dir, or a plain flag (no file after it)
        if i + 1 < len(fixed) and not fixed[i + 1].startswith("-"):
            args += [fixed[i], os.path.join(work, fixed[i + 1])]
            i += 2
        else:
            args.append(fixed[i])
            i += 1
    for k in allowed:
        v = opts.get(k)
        if v in (None, "", False) or (k == "arch" and cmd == "gatesim"):
            continue
        if k == "area":
            args.append("--area")
            continue
        if not TOKEN.match(str(v)):
            raise ValueError("bad option %s" % k)
        args += ["--" + k, str(v)]
    return args + [design]


def run(req):
    cmd = req.get("cmd", "")
    if cmd not in OUTPUTS:
        raise ValueError("unknown command %r" % cmd)
    name = req.get("name") or "design"
    if not TOKEN.match(name) or "." in name:
        raise ValueError("bad design name")
    source = req.get("source", "")
    if len(source) > 1_000_000:
        raise ValueError("design too large")
    work = os.path.join(WORK, name)
    os.makedirs(work, exist_ok=True)
    for f in FILES:
        p = os.path.join(work, f)
        if os.path.exists(p):
            os.remove(p)
    design = os.path.join(work, name + ".lee")
    with open(design, "w", encoding="utf-8") as h:
        h.write(source)
    args = build_args(cmd, req.get("opts") or {}, work, design)
    env = dict(os.environ, LEEDA_HOME=HOME)
    t0 = time.time()
    with RUN_LOCK:
        try:
            p = subprocess.run([LEEDA] + args, capture_output=True, text=True, timeout=TIMEOUT, env=env, cwd=HOME)
            code, out, err = p.returncode, p.stdout, p.stderr
        except subprocess.TimeoutExpired:
            code, out, err = 124, "", "leeda: timed out after %d s\n" % TIMEOUT
    files = {}
    for f in FILES:
        p = os.path.join(work, f)
        if os.path.exists(p):
            if f.endswith(".bin"):
                with open(p, "rb") as h:
                    files[f] = "base64:" + base64.b64encode(h.read()).decode()
            else:
                with open(p, encoding="utf-8", errors="replace") as h:
                    files[f] = h.read()
    # paths in messages: show the design as its own name, not the work path
    out = out.replace(design, name + ".lee").replace(work + "/", "")
    err = err.replace(design, name + ".lee").replace(work + "/", "")
    return {"code": code, "out": out, "err": err, "files": files, "secs": round(time.time() - t0, 2),
            "argv": ["leeda"] + [a.replace(work + "/", "").replace(design, name + ".lee") for a in args]}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *a):
        sys.stderr.write("serve: " + (fmt % a) + "\n")

    def send(self, code, body, ctype="application/json; charset=utf-8"):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def local(self):
        """Only pages served from this address (no DNS rebinding)."""
        host = self.headers.get("Host", "").rsplit(":", 1)[0]
        if host in ("127.0.0.1", "localhost", "[::1]"):
            return True
        self.send(403, "forbidden", "text/plain")
        return False

    def do_GET(self):
        if not self.local():
            return
        path = self.path.split("?")[0]
        if path == "/api/examples":
            return self.send(200, json.dumps(examples()))
        if path == "/api/version":
            return self.send(200, json.dumps({"home": HOME}))
        f = STATIC.get(path)
        if not f:
            return self.send(404, "not found", "text/plain")
        with open(os.path.join(WEB, f), "rb") as h:
            self.send(200, h.read(), TYPES[os.path.splitext(f)[1]])

    def do_POST(self):
        if not self.local():
            return
        if self.path != "/api/run":
            return self.send(404, "not found", "text/plain")
        # a page from another site cannot post JSON here without a preflight we never answer
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            return self.send(415, json.dumps({"error": "JSON only"}))
        n = int(self.headers.get("Content-Length", "0"))
        try:
            req = json.loads(self.rfile.read(n) or b"{}")
            self.send(200, json.dumps(run(req)))
        except (ValueError, KeyError) as e:
            self.send(400, json.dumps({"error": str(e)}))


def main():
    port = 8137
    a = sys.argv[1:]
    if "--port" in a:
        port = int(a[a.index("--port") + 1])
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    url = "http://127.0.0.1:%d/" % srv.server_address[1]
    print("leeda web UI: " + url, flush=True)
    if "--open" in a:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
