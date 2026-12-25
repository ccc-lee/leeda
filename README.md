# leeda

English | [繁體中文](README.tw.md)

An EDA toolchain written in [Lee](https://github.com/ccc-lee/lee), whose hardware description language is
also Lee. Modeled on [rueda](https://github.com/ccc-eda/rueda) (`reda`). Roadmap (Chinese): [doc/roadmap.md](doc/roadmap.md).

```lee
import Leeda
open Leeda

def counter : Module := Module.build "counter" do
  let en ← input "en" 1
  let q ← reg "q" 8 0
  q <== mux en (q + 1) q
  output "count" q

def counterTest : Test := Test.build "counter" counter do
  poke "en" 1
  ticks 3
  expect "count" 3
```

Signals are `Sig n`: widths are types, so `a + b` with different widths, or a slice outside a signal, is an
error from Lee's checker.

```sh
bin/leeda sim examples/counter.lee            # run the tests; --trace, --vcd wave.vcd, --test NAME
bin/leeda verilog -o counter.v examples/counter.lee   # word-level Verilog; --tb tb.v: an iverilog testbench
bin/leeda synth -o counter.json --verilog counter_net.v examples/counter.lee   # gate netlist
bin/leeda gatesim examples/counter.lee        # the tests on the netlist
bin/leeda equiv examples/mac.lee             # yosys proves the netlist equal to the RTL
bin/leeda fpga --asc c.asc --bin c.bin examples/counter.lee   # iCE40: LUT4 / carry / DFF mapping, nextpnr-ice40, icepack
bin/leeda gatesim ice40 examples/counter.lee  # the tests on the LUT mapping; equiv --arch ice40 proves it
bin/leeda fpga --no-reset --pcf examples/icebreaker.pcf --bin hello.bin examples/uart.lee   # "Hi from Lee!" on an iCEBreaker
bin/leeda fpga --asc rf.asc examples/regfile.lee   # memories with synchronous reads become SB_RAM40_4K block RAM
bin/leeda fpga --asc sine.asc examples/sine.lee   # a ROM (memInit, no write port) in block RAM, contents in INIT_*
bin/leeda sim examples/rv32i.lee   # an RV32I processor, checked program by program against Lee's ISA model Models.RiscV
bin/leeda sim tests/riscv/rv32ui.lee   # riscv-tests' rv32ui suite on it (regenerate with tools/rv32ui.sh)
bin/leeda fpga --no-reset --pcf examples/icebreaker.pcf --bin soc.bin examples/soc.lee   # the processor prints "Hi from RISC-V!" on an iCEBreaker
bin/leeda asic -o counter_sky130.v examples/counter.lee   # SKY130 standard cells (pdk/sky130hd), area
bin/leeda gatesim sky130 examples/counter.lee # the tests on the cell netlist; equiv --arch sky130 proves it
bin/leeda formal examples/fifo.lee            # prove the design's `always` properties (yosys k-induction), or a counterexample
bin/leeda sta examples/gcd.lee                # static timing from the Liberty tables: clock period, critical path
bin/leeda list examples/alu.lee
bin/leeda check examples/alu.lee
./test.sh                                     # unit tests + every example (simulator vs iverilog)
```

Needs Lee (`LEE=/path/to/lee`, default `lee` on `PATH`; tested with the version `./test.sh` prints) and,
for the cross-checks and the FPGA flow, iverilog, yosys, nextpnr-ice40 and icepack.

## Web interface

```bash
bin/leeda serve --open      # http://127.0.0.1:8137/
```

Edit a design, simulate it (waveforms), see its Verilog, synthesize, run gate-level simulation, prove
equivalence, run the iCE40 flow and download the outputs, all on one page. The server is `web/serve.py`
(Python's standard library only, listening on localhost only).

## License

MIT
