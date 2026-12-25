#!/bin/sh
# leeda's tests: `lee test` (unit tests in tests/), then every example:
#   sim      its tests in the RTL simulator
#   iverilog the word-level Verilog under iverilog prints the simulator's trace
#   synth    the netlist; yosys reads the JSON back (read_json, check -assert)
#   gatesim  the tests on the netlist (leeda's gate-level simulator)
#   netlist  the netlist's structural Verilog under iverilog prints the same trace
#   equiv    yosys proves the netlist equal to the RTL (equiv_induct, else sat -tempinduct)
#   ice40sim the tests on the iCE40 LUT mapping;  ice40eq  yosys proves the mapping equal to the RTL
#   asicsim, asiceq  the same for the SKY130 standard-cell mapping (yosys reads the Liberty file)
# then the counter through nextpnr-ice40 and icepack.
# LEE: the lee executable (default: lee on PATH). --quick: skip gatesim.
set -e
cd "$(dirname "$0")"
LEE="${LEE:-lee}"
export LEE
quick=0; [ "$1" = "--quick" ] && quick=1
echo "using $("$LEE" --version)"
"$LEE" test
out="build/test"
rm -rf "$out"; mkdir -p "$out"
fail=0
check() { # name, step, command...
  n=$1; step=$2; shift 2
  if "$@" > "$out/$n.$step.log" 2>&1; then printf ' %s' "$step"
  else printf ' FAIL:%s\n' "$step"; tail -5 "$out/$n.$step.log"; fail=1; fi
}
same() { diff "$1" "$2" > /dev/null; }
have() { command -v "$1" > /dev/null; }
for f in examples/*.lee; do
  n=$(basename "$f" .lee)
  printf '%-10s' "$n"
  # a design marked `-- leeda: big` (the processor) skips the checks on its flat gate netlist,
  # where its memories are tens of thousands of gates: those on the iCE40 mapping (block RAM) stay
  big=0; grep -q '^-- leeda: big' "$f" && big=1
  check "$n" sim bin/leeda sim "$f"
  bin/leeda sim --trace "$f" | grep -v '^test ' > "$out/$n.trace" || true
  [ $big = 1 ] || check "$n" synth bin/leeda synth -o "$out/$n.json" --verilog "$out/${n}_net.v" "$f"
  if have iverilog; then
    # each test: the word-level Verilog and the netlist of its module under iverilog give the simulator's trace
    : > "$out/$n.iv"; : > "$out/$n.niv"
    for t in $(bin/leeda list "$f" | awk '$1 == "test" {print $2}'); do
      bin/leeda verilog --test "$t" -o "$out/${n}_$t.v" --tb "$out/${n}_${t}_tb.v" "$f"
      iverilog -g2012 -o "$out/$n.vvp" "$out/${n}_$t.v" "$out/${n}_${t}_tb.v"
      vvp -n "$out/$n.vvp" | grep -v 'finish called' >> "$out/$n.iv"
      [ $big = 1 ] && continue
      bin/leeda synth --test "$t" --verilog "$out/${n}_${t}_net.v" "$f" > /dev/null
      iverilog -g2012 -o "$out/${n}_net.vvp" "$out/${n}_${t}_net.v" "$out/${n}_${t}_tb.v"
      vvp -n "$out/${n}_net.vvp" | grep -v 'finish called' >> "$out/$n.niv"
    done
    check "$n" iverilog same "$out/$n.trace" "$out/$n.iv"
    [ $big = 1 ] || check "$n" netlist same "$out/$n.trace" "$out/$n.niv"
  fi
  [ $quick = 1 ] || [ $big = 1 ] || check "$n" gatesim bin/leeda gatesim "$f"
  [ $quick = 1 ] || check "$n" ice40sim bin/leeda gatesim ice40 "$f"
  [ $quick = 1 ] || [ $big = 1 ] || check "$n" asicsim bin/leeda gatesim sky130 "$f"
  if have yosys && [ $big = 1 ]; then
    check "$n" formal bin/leeda formal "$f"
    check "$n" ice40eq bin/leeda equiv --arch ice40 --timeout 600 "$f"
  elif have yosys; then
    check "$n" readback yosys -q -p "read_json $out/$n.json; hierarchy -check -auto-top; check -assert"
    check "$n" equiv bin/leeda equiv --timeout 300 "$f"
    check "$n" ice40eq bin/leeda equiv --arch ice40 --timeout 300 "$f"
    check "$n" asiceq bin/leeda equiv --arch sky130 --timeout 300 "$f"
  fi
  echo
done
# static timing: the counter's 8-bit increment is a few cells deep, the multiplier much deeper
if bin/leeda sta examples/counter.lee > "$out/sta_counter.log" 2>&1 && bin/leeda sta examples/mac.lee > "$out/sta_mac.log" 2>&1 &&
   python3 -c "
import re, sys
p = [float(re.search(r'clock period ([0-9.]+) ns', open(f).read()).group(1)) for f in sys.argv[1:]]
sys.exit(0 if 0.5 < p[0] < 3 and p[1] > 2 * p[0] else 1)" "$out/sta_counter.log" "$out/sta_mac.log"
then echo "ok   sta: counter $(grep -o 'fmax [0-9.]* MHz' "$out/sta_counter.log"), mac $(grep -o 'fmax [0-9.]* MHz' "$out/sta_mac.log")"
else echo "FAIL sta"; cat "$out/sta_counter.log"; fail=1; fi
if have yosys; then
  # properties: the FIFO's and the LFSR's are proved; a FIFO claiming one word less capacity is refuted
  for f in fifo lfsr; do
    if bin/leeda formal examples/$f.lee > "$out/formal_$f.log" 2>&1; then echo "ok   formal: $f's properties proved"
    else echo "FAIL formal $f"; cat "$out/formal_$f.log"; fail=1; fi
  done
  sed 's/cnt.leu 4/cnt.leu 3/' examples/fifo.lee > "$out/fifo_bad.lee"
  code=0; bin/leeda formal "$out/fifo_bad.lee" > "$out/formal_bad.log" 2>&1 || code=$?
  if [ $code = 1 ] && grep -q "counterexample" "$out/formal_bad.log"; then echo "ok   formal: a false property gets a counterexample"
  else echo "FAIL formal: the false property"; cat "$out/formal_bad.log"; fail=1; fi
  # a property that holds but is not inductive alone: unknown (exit 3)
  code=0; bin/leeda formal tests/formal_weak.lee > "$out/formal_weak.log" 2>&1 || code=$?
  if [ $code = 3 ]; then echo "ok   formal: a non-inductive property is reported as not proved"
  else echo "FAIL formal: a non-inductive property"; cat "$out/formal_weak.log"; fail=1; fi
  # a broken netlist must be refuted: the counter's first AND made an OR
  python3 -c "import sys; s=open(sys.argv[1]).read(); open(sys.argv[2],'w').write(s.replace('\"\$_AND_\"','\"\$_OR_\"',1))" \
    "$out/counter.json" "$out/counter_bad.json"
  if have nextpnr-ice40 && have icepack; then
    if bin/leeda fpga --asc "$out/counter.asc" --bin "$out/counter.bin" examples/counter.lee > "$out/fpga.log" 2>&1 &&
       [ -s "$out/counter.bin" ]; then echo "ok   counter: iCE40 place, route and bitstream"
    else echo "FAIL counter: iCE40 flow"; tail -5 "$out/fpga.log"; fail=1; fi
    # the iCEBreaker demo: no reset pin, the board's pins, timing met at 12 MHz
    if bin/leeda fpga --no-reset --pcf examples/icebreaker.pcf --bin "$out/hello.bin" examples/uart.lee > "$out/hello.log" 2>&1 &&
       [ -s "$out/hello.bin" ] && grep -q "PASS at 12.00 MHz" "$out/hello.log"; then echo "ok   uart: iCEBreaker bitstream (no reset, pins from the PCF)"
    else echo "FAIL uart: iCEBreaker flow"; tail -5 "$out/hello.log"; fail=1; fi
    # block RAM: the register file's memory becomes SB_RAM40_4K, placed and routed, and the
    # mapping under yosys's own iCE40 cell models (iverilog) gives the simulator's trace
    cells_sim="$(yosys-config --datdir)/ice40/cells_sim.v"
    if bin/leeda fpga --device hx8k --package ct256 --asc "$out/rf.asc" -o "$out/rf.json" examples/regfile.lee > "$out/rf.log" 2>&1 &&
       grep -q "4 SB_RAM40_4K" "$out/rf.log" && grep -q "ICESTORM_RAM: *4/" "$out/rf.log" &&
       yosys -q -p "read_verilog -lib $cells_sim; read_json $out/rf.json; write_verilog -noattr $out/rf_ice.v" &&
       iverilog -g2012 -o "$out/rf_ice.vvp" "$out/rf_ice.v" "$out/regfile_regfileTest_tb.v" "$cells_sim" 2> /dev/null &&
       vvp -n "$out/rf_ice.vvp" | grep -v 'finish called' | diff -q - "$out/regfile.trace" > /dev/null
    then echo "ok   regfile: block RAM placed and routed; agrees with yosys's SB_RAM40_4K model"
    else echo "FAIL regfile: block RAM flow"; tail -5 "$out/rf.log"; fail=1; fi
    # a ROM in block RAM: its contents in the INIT parameters, read back by yosys's cell model
    if bin/leeda fpga --asc "$out/sine.asc" -o "$out/sine.json" examples/sine.lee > "$out/sine.log" 2>&1 &&
       grep -q "1 SB_RAM40_4K" "$out/sine.log" &&
       yosys -q -p "read_verilog -lib $cells_sim; read_json $out/sine.json; write_verilog -noattr $out/sine_ice.v" &&
       iverilog -g2012 -o "$out/sine_ice.vvp" "$out/sine_ice.v" "$out/sine_sineTest_tb.v" "$cells_sim" 2> /dev/null &&
       vvp -n "$out/sine_ice.vvp" | grep -v 'finish called' | diff -q - "$out/sine.trace" > /dev/null
    then echo "ok   sine: a ROM in block RAM, its INIT parameters agree with yosys's SB_RAM40_4K model"
    else echo "FAIL sine: ROM in block RAM"; tail -5 "$out/sine.log"; fail=1; fi
    # the RV32I processor on the HX8K: memory and register file in block RAM, timing met at 12 MHz,
    # and every program of its test benches on the mapping under yosys's iCE40 cell models
    if bin/leeda fpga --device hx8k --package ct256 --asc "$out/rv.asc" -o "$out/rv.json" examples/rv32i.lee > "$out/rv.log" 2>&1 &&
       grep -q "8 SB_RAM40_4K" "$out/rv.log" && grep -q "PASS at 12.00 MHz" "$out/rv.log" &&
       yosys -q -p "read_verilog -lib $cells_sim; read_json $out/rv.json; write_verilog -noattr $out/rv_ice.v"; then
      : > "$out/rv_ice.trace"
      for t in $(bin/leeda list examples/rv32i.lee | awk '$1 == "test" {print $2}'); do
        iverilog -g2012 -o "$out/rv_ice.vvp" "$out/rv_ice.v" "$out/rv32i_${t}_tb.v" "$cells_sim" 2> /dev/null &&
          vvp -n "$out/rv_ice.vvp" | grep -v 'finish called' >> "$out/rv_ice.trace"
      done
      if same "$out/rv_ice.trace" "$out/rv32i.trace"
      then echo "ok   rv32i: $(grep -o '[0-9]* SB_LUT4' "$out/rv.log"), 8 block RAMs, $(grep -o '[0-9.]* MHz' "$out/rv.log" | head -1); its programs pass under yosys's cell models"
      else echo "FAIL rv32i: the iCE40 mapping under yosys's cell models"; fail=1; fi
    else echo "FAIL rv32i: iCE40 flow"; tail -5 "$out/rv.log"; fail=1; fi
    # the RISC-V system: the iCEBreaker bitstream (timing met at 12 MHz), and the fast variant's
    # line, cycle by cycle, under yosys's cell models (the program boots from the INIT parameters)
    if bin/leeda fpga --no-reset --pcf examples/icebreaker.pcf --bin "$out/soc.bin" examples/soc.lee > "$out/soc.log" 2>&1 &&
       [ -s "$out/soc.bin" ] && grep -q "PASS at 12.00 MHz" "$out/soc.log" &&
       bin/leeda fpga --top soc_fast -o "$out/socf.json" examples/soc.lee > /dev/null 2>&1 &&
       yosys -q -p "read_verilog -lib $cells_sim; read_json $out/socf.json; write_verilog -noattr $out/socf_ice.v"; then
      : > "$out/socf_ice.trace"
      for t in socTest socLine; do
        iverilog -g2012 -o "$out/socf.vvp" "$out/socf_ice.v" "$out/soc_${t}_tb.v" "$cells_sim" 2> /dev/null &&
          vvp -n "$out/socf.vvp" | grep -v 'finish called' >> "$out/socf_ice.trace"
      done
      if same "$out/socf_ice.trace" "$out/soc.trace"
      then echo "ok   soc: RISC-V system bitstream for the iCEBreaker; the mapped line matches the simulation"
      else echo "FAIL soc: the mapped system's line under yosys's cell models"; fail=1; fi
    else echo "FAIL soc: iCEBreaker flow"; tail -5 "$out/soc.log"; fail=1; fi
  fi
  for m in induct sat; do
    if bin/leeda equiv --method $m --gate "$out/counter_bad.json" examples/counter.lee > "$out/bad_$m.log" 2>&1; then
      echo "FAIL a broken netlist passed equiv --method $m"; fail=1
    else echo "ok   a broken netlist is refuted (equiv --method $m)"; fi
  done
  # a netlist whose register starts elsewhere: the LFSR with one initial value flipped
  python3 -c "import sys; s=open(sys.argv[1]).read(); open(sys.argv[2],'w').write(s.replace('\"init\": \"1\"','\"init\": \"0\"',1))" \
    "$out/lfsr.json" "$out/lfsr_bad.json"
  if bin/leeda equiv --gate "$out/lfsr_bad.json" examples/lfsr.lee > "$out/bad_init.log" 2>&1; then
    echo "FAIL a netlist with a wrong initial value passed equiv"; fail=1
  else echo "ok   a wrong initial value is refuted (equiv)"; fi
fi
# the web UI's server (web/serve.py) through its API
if python3 web/test.py 2> "$out/web.log"; then :; else fail=1; tail -5 "$out/web.log"; fi
# riscv-tests' rv32ui suite on the processor (generated by tools/rv32ui.sh), against Models.RiscV
if [ $quick = 0 ]; then
  if bin/leeda sim tests/riscv/rv32ui.lee > "$out/rv32ui.log" 2>&1 && ! grep -qv ': ok' "$out/rv32ui.log"
  then echo "ok   rv32ui: $(grep -c ': ok' "$out/rv32ui.log") riscv-tests pass, matching Models.RiscV"
  else echo "FAIL rv32ui: riscv-tests"; grep -v ': ok' "$out/rv32ui.log" | head -5; fail=1; fi
fi
[ $fail = 0 ] && echo "all ok" || echo "FAILED"
exit $fail
