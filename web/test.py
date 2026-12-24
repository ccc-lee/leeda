#!/usr/bin/env python3
"""Tests web/serve.py: starts it on a free port and runs a design through the API."""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

HOME = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    p = subprocess.Popen([sys.executable, os.path.join(HOME, "web", "serve.py"), "--port", "0"],
                         stdout=subprocess.PIPE, text=True)
    fails = 0
    try:
        url = p.stdout.readline().split(": ", 1)[1].strip()

        def get(path, host=None):
            req = urllib.request.Request(url + path)
            if host:
                req.add_header("Host", host)
            return urllib.request.urlopen(req, timeout=30)

        def post(body, ctype="application/json"):
            req = urllib.request.Request(url + "api/run", data=json.dumps(body).encode(),
                                         headers={"Content-Type": ctype})
            try:
                with urllib.request.urlopen(req, timeout=600) as r:
                    return r.status, json.loads(r.read())
            except urllib.error.HTTPError as e:
                return e.code, None

        def check(what, ok):
            nonlocal fails
            print(("ok   " if ok else "FAIL ") + "web: " + what)
            fails += 0 if ok else 1

        page = get("").read().decode()
        check("serves the page", "<title>leeda</title>" in page)
        exs = json.loads(get("api/examples").read())
        counter = next((x for x in exs if x["name"] == "counter"), None)
        check("lists the examples", counter is not None and len(exs) >= 5)
        try:
            get("", host="evil.example")
            check("refuses another Host", False)
        except urllib.error.HTTPError as e:
            check("refuses another Host", e.code == 403)
        code, _ = post({"cmd": "sim"}, ctype="text/plain")
        check("refuses a non-JSON post", code == 415)
        code, _ = post({"cmd": "rm", "source": ""})
        check("refuses an unknown command", code == 400)
        code, _ = post({"cmd": "sim", "source": "", "opts": {"test": "a; rm -rf /"}})
        check("refuses a bad option", code == 400)
        code, r = post({"cmd": "sim", "name": "counter", "source": counter["text"]})
        check("sim runs a design and returns its VCD",
              code == 200 and r["code"] == 0 and "ok" in r["out"] and "$enddefinitions" in r["files"].get("wave.vcd", ""))
        code, r = post({"cmd": "synth", "name": "counter", "source": counter["text"]})
        check("synth returns the netlist", code == 200 and r["code"] == 0 and '"$_DFF_P_"' in r["files"].get("netlist.json", ""))
        code, r = post({"cmd": "asic", "name": "counter", "source": counter["text"]})
        check("asic returns the SKY130 netlist", code == 200 and r["code"] == 0 and "sky130_fd_sc_hd__dfxtp_1" in r["files"].get("sky130.v", ""))
        fifo = next(e for e in exs if e["name"] == "fifo")
        code, r = post({"cmd": "formal", "name": "fifo", "source": fifo["text"]})
        check("formal proves the FIFO's properties", code == 200 and r["code"] == 0 and "hold in every reachable state" in r["out"])
        bad = counter["text"].replace("mux en (q + 1) q", "mux en (q + 1) en")
        code, r = post({"cmd": "check", "name": "counter", "source": bad})
        check("reports an error at its line", code == 200 and r["code"] != 0 and "counter.lee:" in r["err"])
    finally:
        p.terminate()
        p.wait()
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
