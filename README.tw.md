# leeda

[English](README.md) | 繁體中文

用 [Lee](https://github.com/ccc-lee/lee) 寫成的 EDA 工具鏈，硬體描述語言也是 Lee。仿照
[rueda](https://github.com/ccc-eda/rueda)（`reda`）。路線圖：[doc/roadmap.md](doc/roadmap.md)。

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

訊號的型別是 `Sig n`：寬度就是型別，所以不同寬度的 `a + b`、或超出訊號範圍的切片，都會被 Lee 的檢查器報錯。

```sh
bin/leeda sim examples/counter.lee            # 執行測試；--trace、--vcd wave.vcd、--test NAME
bin/leeda verilog -o counter.v examples/counter.lee   # 字組層級的 Verilog；--tb tb.v：iverilog 測試平台
bin/leeda synth -o counter.json --verilog counter_net.v examples/counter.lee   # 閘級網表
bin/leeda gatesim examples/counter.lee        # 在網表上跑測試
bin/leeda equiv examples/mac.lee             # 用 yosys 證明網表與 RTL 等價
bin/leeda fpga --asc c.asc --bin c.bin examples/counter.lee   # iCE40：LUT4／進位／DFF 對映、nextpnr-ice40、icepack
bin/leeda gatesim ice40 examples/counter.lee  # 在 LUT 對映上跑測試；equiv --arch ice40 證明它
bin/leeda fpga --no-reset --pcf examples/icebreaker.pcf --bin hello.bin examples/uart.lee   # 在 iCEBreaker 上印出 "Hi from Lee!"
bin/leeda fpga --asc rf.asc examples/regfile.lee   # 同步讀取的記憶體變成 SB_RAM40_4K 區塊 RAM
bin/leeda fpga --asc sine.asc examples/sine.lee   # ROM（memInit、沒有寫入埠）放進區塊 RAM，內容在 INIT_*
bin/leeda sim examples/rv32i.lee   # RV32I 處理器，逐個程式與 Lee 的 ISA 模型 Models.RiscV 比對
bin/leeda sim tests/riscv/rv32ui.lee   # 在處理器上跑 riscv-tests 的 rv32ui（用 tools/rv32ui.sh 重新產生）
bin/leeda fpga --no-reset --pcf examples/icebreaker.pcf --bin soc.bin examples/soc.lee   # 處理器在 iCEBreaker 上印出 "Hi from RISC-V!"
bin/leeda asic -o counter_sky130.v examples/counter.lee   # SKY130 標準元件（pdk/sky130hd）、面積
bin/leeda gatesim sky130 examples/counter.lee # 在元件網表上跑測試；equiv --arch sky130 證明它
bin/leeda formal examples/fifo.lee            # 證明設計的 `always` 性質（yosys k-induction），或給出反例
bin/leeda sta examples/gcd.lee                # 依 Liberty 表做靜態時序分析：時脈週期、關鍵路徑
bin/leeda list examples/alu.lee
bin/leeda check examples/alu.lee
./test.sh                                     # 單元測試加上每個範例（模擬器對照 iverilog）
```

需要 Lee（`LEE=/path/to/lee`，預設用 `PATH` 上的 `lee`；測試過的版本見 `./test.sh` 的輸出）；交叉檢查與 FPGA
流程另外需要 iverilog、yosys、nextpnr-ice40 和 icepack。

## 網頁介面

```bash
bin/leeda serve --open      # http://127.0.0.1:8137/
```

編輯設計、模擬（波形）、Verilog、合成、閘級模擬、等價證明、iCE40 流程與下載產出檔，都在同一頁；伺服器是 `web/serve.py`（只用 Python 標準函式庫，只聽本機）。

## 授權

MIT
