# SKY130 hd standard cells (subset)

`sky130_fd_sc_hd__tt_025C_1v80.lib`: a subset of SkyWater's `sky130_fd_sc_hd`
standard-cell library, typical corner, without the power tables: the cells
leeda's ASIC flow maps to (inverters, buffers, nand/nor/and/or 2–3, xor/xnor,
a21oi, o21ai, a22oi, o22ai, a21o, o21a, mux2, flip-flops), several drive strengths.

Taken from rueda (`eda/pdk/sky130hd`), which made it with `tools/sky130_subset.py`
from OpenROAD-flow-scripts' `flow/platforms/sky130hd`.

Copyright 2020 The SkyWater PDK Authors. Licensed under the Apache License,
Version 2.0 (`LICENSE`); this subset is a modified version (cells and tables removed).
