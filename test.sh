#!/bin/sh
# leeda's tests: `lee test` (unit tests in tests/), then every example:
# its tests in the simulator, and the generated Verilog under iverilog,
# which must print the simulator's trace line for line.
# LEE: the lee executable (default: lee on PATH).
set -e
cd "$(dirname "$0")"
LEE="${LEE:-lee}"
export LEE
echo "using $("$LEE" --version)"
"$LEE" test
out="build/test"
rm -rf "$out"; mkdir -p "$out"
fail=0
for f in examples/*.lee; do
  n=$(basename "$f" .lee)
  if ! bin/leeda sim "$f" > "$out/$n.sim"; then cat "$out/$n.sim"; echo "FAIL sim $n"; fail=1; continue; fi
  bin/leeda sim --trace "$f" | grep -v '^test ' > "$out/$n.trace"
  if command -v iverilog >/dev/null; then
    bin/leeda verilog -o "$out/$n.v" --tb "$out/${n}_tb.v" "$f"
    iverilog -g2012 -o "$out/$n.vvp" "$out/$n.v" "$out/${n}_tb.v"
    vvp -n "$out/$n.vvp" | grep -v 'finish called' > "$out/$n.iv"
    if diff "$out/$n.trace" "$out/$n.iv" > /dev/null; then echo "ok   $n: sim, iverilog agree"
    else echo "FAIL $n: iverilog differs"; diff "$out/$n.trace" "$out/$n.iv" | head; fail=1; fi
  else
    echo "ok   $n: sim (no iverilog)"
  fi
done
exit $fail
