# leeda 路線圖

leeda 是用 Lee 語言寫成的 EDA 工具鏈，硬體描述語言也是 Lee。參考設計是 rueda（Rust 寫的 EDA，`reda` 指令），
功能與命令列介面以它為範本：

```sh
leeda sim counter.lee                 # 執行測試平台（RTL 模擬）
leeda synth -o counter.json counter.lee   # 合成成閘級網表（yosys JSON / 結構化 Verilog）
leeda equiv counter.lee               # 用 yosys 證明網表與 RTL 等價
leeda gatesim counter.lee             # 測試平台跑在合成後的網表上
leeda fpga --pcf pins.pcf --bin top.bin top.lee   # iCE40：對映、佈局繞線、位元流
leeda asic --pdk sky130 --gds top.gds top.lee     # 標準元件到 GDS
```

## 為什麼用 Lee 當 HDL

1. **寬度在型別裡**：訊號是 `Sig n`，`a + b` 要求兩邊同寬，`concat : Sig m → Sig n → Sig (m + n)`，
   接錯寬度是型別錯誤，不必等到模擬或 lint。
2. **產生器就是普通函式**：參數化的加法器、FIFO、CPU 用 Lee 的遞迴、串列、高階函式寫成，像 Chisel，
   但語言本身有證明能力。
3. **證明是賣點**：RTL 語意（`Expr.eval`、`Module.step`）是 Lee 的定義，合成（bit-blast）也是 Lee 的定義，
   所以「合成出的網表與 RTL 語意相同」可以是 kernel 檢查過的定理，而不只是 yosys 跑一次等價檢查的結果。
   路線分三層：
   - 運算子層：每個字組運算的 bit-blast 對 `Nat` 語意正確（加法器、比較器、多工器…，沿用 `Std.HdlSpec` 的作法）。
   - 設計層（translation validation）：對一個具體設計產生 Lee 定理檔，用 `bv_decide` 證明網表的一步等於 RTL 的一步。
   - 工具層：`synth_correct`，對所有設計證明 bit-blast 保持語意（需要把 hash-consing 建構器的不變量證出來）。
4. **性質也用 Lee 寫**：設計的不變量（計數器不超過上限、FIFO 不溢位）寫成定理，用 `omega`、`bv_decide`、
   `mealy_invariant` 證明。

## 架構

一條規則，仿 rueda：**字組層 IR（`Leeda.Ir`）與閘級網表（`Leeda.Netlist`）是邊界**。
前端（Lee DSL）產生 IR；模擬、合成、輸出、後端只看 IR 或網表。

```
leeda/
├── src/Main.lee           leeda 指令（git 風格的子指令）
├── src/Leeda.lee          使用者 import 的入口（匯出 DSL）
├── src/Leeda/Ir.lee       字組層 IR：Expr（帶寬度）、Module、語意 Expr.eval / Module.step
├── src/Leeda/Hdl.lee      DSL：Sig n、建構 monad、運算子、Module.build
├── src/Leeda/Sim.lee      RTL 週期模擬、測試平台、VCD
├── src/Leeda/Verilog.lee  IR → 字組層 Verilog（給 yosys 與 iverilog 當參考）
├── src/Leeda/Netlist.lee  閘級網表（yosys 內部元件 $_AND_ $_DFF_P_ …），結構雜湊
├── src/Leeda/Synth.lee    IR → 網表（bit-blast、常數傳遞）
├── src/Leeda/Yosys.lee    網表 → yosys JSON、結構化 Verilog
├── src/Leeda/GateSim.lee  網表模擬
├── bin/leeda              啟動指令（設 LEEDA_HOME，需要時以 lee build 編譯 build/leeda）
├── src/Leeda/Driver.lee   子指令在設計檔上的實作
├── examples/              範例設計
└── tests/                 lee test 的測試；test.sh 另跑 yosys / iverilog 流程
```

**設計檔怎麼被執行**：設計檔是普通的 `.lee` 檔（`import Leeda`，宣告 `def counter : Module := …`、
`def counterTest : Test := …`）。`leeda` 掃描檔案中型別為 `Module`／`Test` 的頂層定義，在檔案後面接上一個
`main`（呼叫 `Leeda.Driver`），以 `LEE_PATH` 指向 leeda 的 `src/`，交給 `lee run`（或 `--native` 時 `lee build`）。
使用者的行號不變，錯誤訊息直接對得上。

時脈與重置：每個模組有隱含的 `clk` 與同步重置 `rst`（重置到暫存器的初值），與 `Std.Rtl` 相同。

## 里程碑

版本號是實作順序，表格依主題分組。狀態：✅ 完成　🚧 進行中　⏸ 暫停（等待 Lee）　⬜ 未開始

### M1 Lee HDL 前端與 RTL 模擬

| 版本 | 內容 | 狀態 |
|---|---|---|
| v0.1 | 專案骨架（`lee.toml`、`bin/leeda`、`test.sh`）；`Leeda.Ir`：帶寬度的 `Expr`（常數、參考、not/and/or/xor、add/sub/mul、eq/ult/slt、mux、concat、slice、常數位移、歸約）、`Module`、語意 `Expr.eval`、`Module.step`、`Module.problems`；`Leeda.Hdl`：`Sig n`、`Build` monad（`input`、`output`、`wire`、`node`、`reg`、`<==`）、運算子、以 `requires` 檢查範圍的 `slice`/`bit`/`zext`；`Leeda.Sim`：週期模擬與 `Test`（`poke`/`expect`/`peek`/`tick`）、VCD；`leeda sim`、`list`、`check`、`verilog`（字組層 Verilog 與 iverilog 測試平台）；`test.sh` 比對 iverilog 與 leeda 模擬 | ✅ |

### M2 閘級網表、輸出與對 yosys 的驗證

| 版本 | 內容 | 狀態 |
|---|---|---|
| v0.2 | `Leeda.Netlist`（`$_NOT_ $_AND_ $_OR_ $_XOR_ $_MUX_ $_DFF_P_`，常數折疊、結構雜湊、死邏輯移除）；`Leeda.Synth` bit-blast 所有運算；`Leeda.Yosys` 輸出 yosys JSON 與結構化 Verilog；`Leeda.GateSim`；`leeda synth`、`gatesim`、`equiv`（yosys `equiv_make`/`equiv_induct`，`--timeout`）；`test.sh` 每個範例跑 sim、iverilog（RTL 與網表）、gatesim、yosys `read_json` 讀回、equiv | ✅ |
| v0.3 | `leeda equiv --method auto\|induct\|sat`：`induct` 是 yosys `equiv_make`/`equiv_induct`（依名稱配對，快）；`sat` 是兩個設計的 miter 以 `sat -tempinduct` 從全零狀態證明（乘法器也能證，`mac` 約 30 秒）；`auto` 先 `induct` 20 秒，逾時改 `sat`。`--gate NET.json` 檢查任何網表；`test.sh` 確認壞掉的網表會被兩種方法駁回。ABC `dprove` 的 AIGER 流程還不對（miter 寫成 AIGER 後在第 0 拍就報不等），留待之後 | ✅ |
| v0.4 | 原生執行：每個子指令預設以 `lee build` 編成原生程式（以設計檔、leeda 原始碼、同目錄 `.lee` 檔與 lee 版本的雜湊快取在 `build/cache/`），`gcd` 的 gatesim 從 26 秒降到 0.5 秒；`--vm` 改回 VM。DSL：`sext`、`shlV`/`shrV`/`sraV`（桶形位移器）、`switch`、`Mem`（暫存器檔，`read`/`write`）；範例 `fifo`、`shifter`、`shiftreg`（以遞迴產生的 n 級移位暫存器） | ✅ |
| v0.5 | 運算子層證明（`Leeda.Proof.Arith`，kernel 檢查）：合成的算術電路改寫成對閘代數 `Leeda.Gates` 泛型（`Netlist` 上建節點、`Bool` 上計算），所以證明的就是合成實際執行的定義。已證：`addc_spec`、`add_eval`（= `Expr.eval` 的 `+`）、`sub_eval`、`sub_carry_le`、`ult_eval`、`eq_eval`、`val_inj`，以及連到 IR 的 `blast_add`/`blast_sub`。尚未證：乘法、有號比較、`Netlist.mk…` 的常數折疊與結構雜湊（目前由 gatesim 與 yosys 等價檢查把關）| ✅ |
| v0.6 | `leeda prove`：對具體設計產生 Lee 定理檔，`bv_decide` 證明網表一步 = RTL 一步。**暫停（等 Lee）**：實驗中把網表寫成 `let` 鏈，`bv_decide` 會把共用的節點展開，6 位元漣波加法器超過 5 分鐘，16 位元被記憶體耗盡殺掉；需要 `bv_decide` 保留 `let` 共用（DAG），見 lee-requests #10 | ⏸ |
| v0.13a | 運算共享：`select` 在同一對運算元的 `a + b` 與 `a - b` 之間選擇時，合成一個加法器 `a + (b ⊕ t) + t`（`Gates.addsub`，`addsub_eval` 證明它在 t=0 時加、t=1 時減）。共享不一定划算（`a < b` 原本借用減法器的進位鏈，共享後要另建），所以合成兩種網表（`Synth.variants`），iCE40 取 LUT 少者、SKY130 取面積小者、通用網表取閘數少者。alu iCE40：83 → 74 LUT（yosys 81）| ✅ |
| v0.17 | 網表最佳化（重寫規則、常數暫存器、重複暫存器合併），每個最佳化都以 `equiv` 驗證；與 yosys `synth` 的元件數比較 | ⬜ |
| v0.14 | 設計性質：DSL 的 `always "名稱" cond`（IR 的 `Module.asserts`，寬度須為 1）。模擬在每個時脈邊緣與結尾檢查，每個性質只報第一次失敗；Verilog 輸出 `prop_<i>` 線與 `` `ifdef FORMAL `` 的 `assert`；`leeda formal` 用 yosys `sat -tempinduct -prove-asserts`（暫存器從初值開始，初值 0 也明確給定）證明所有性質對任何輸入序列成立，三種結果：證明（exit 0）、反例（exit 1，印出從初值起每個週期的輸入與暫存器、哪個性質失敗）、未知（exit 3：前 N 週期沒有反例但歸納步驟失敗，提示補一個排除不可達狀態的不變量，所有性質一起當歸納假設）。範例：fifo「count ≤ 4」「wr − rd = count」、lfsr「狀態不為 0」都被證明；把容量改成 3 得到四次 push 的反例；兩個同步計數器的弱性質未知，補上 `a = b` 後證明 | ✅ |

### M3 FPGA 流程（iCE40）

| 版本 | 內容 | 狀態 |
|---|---|---|
| v0.7 | `Leeda.Ice40`：4 輸入 LUT 對映（每個節點列舉至多 10 個 ≤4 葉的 cut，取深度最小者，從輸出與 DFF 輸入覆蓋；INIT 由錐體在 16 種輸入上求值），輸出 `SB_LUT4`/`SB_DFF` 的 JSON；`leeda fpga`（`-o`、`--asc`、`--bin`、`--pcf`、`--device`、`--package`、`--seed`）呼叫 nextpnr-ice40 與 icepack，印出使用率與最高頻率；`leeda gatesim ice40`（LUT 由 INIT 還原成多工樹再模擬）；`leeda equiv --arch ice40`（yosys 以 SB_LUT4/SB_DFF 模型證明對映後的網表等於 RTL）。counter：22 LUT、約 99 MHz（UP5K）| ✅ |
| v0.8 | FPGA 品質：正反器分類成 `SB_DFF`/`SB_DFFE`/`SB_DFFSR`/`SB_DFFSS`/`SB_DFFESR`/`SB_DFFESS`，吸收保持多工與同步重置邏輯（`SB_DFFESR` 只在致能時重置，所以致能改成 `e ∨ rst`，每個暫存器共用一個 LUT）；cut 選擇加上 area flow（`--area`；預設深度優先、面積次之）；equiv 的 iCE40 元件模型照 Lattice 語意。LUT 數（leeda / yosys `synth_ice40`）：counter 14 / 12+6 carry、fifo 45 / 44+1、alu 82 / 77+15、gcd 116 / 92+16、mac 222 / 191+11、shifter 85 / 82 | ✅ |
| v0.9 | `SB_CARRY` 進位鏈：在網表裡辨認 `Gates.addc` 的全加器進位（`a·b + ci·(a⊕b)`），鏈首的常數進位也接上；每個進位的和位元強制成自己的 LUT（輸入 `I1=a, I2=b, I3=CI`，nextpnr 才會把它和進位裝進同一個邏輯單元），反相器被和位元吸收時改切在反相器輸出上；只用到進位輸出的比較器不值得（每位元多一個反相器和一個單元），兩趟對映後丟掉沒配對的進位；`--no-carry`。HX8K 結果（LC / MHz，leeda 對 yosys `synth_ice40`）：mac 181/173 對 193/139、fifo 79/211 對 80/227、counter 16/287 對 15/365、gcd 123/109 對 96/120（無進位時 118/56）| ✅ |
| v0.11 | 致能取自 `select` 鏈：`mux(s₁, v₁, mux(s₂, v₂, … q))` 在所有 `sᵢ` 為 0 時保持，改成致能 `s₁ ∨ s₂ ∨ …`、資料去掉最後一層保持；gcd 的 x、y 因此用上 `SB_DFFESR`，HX8K 上 123 → 94 LC（yosys 96）、91 MHz。LC 數與 yosys `synth_ice40` 相比（leeda/yosys）：counter 16/15、fifo 78/80、gcd 94/96、mac 181/193、alu 90/81（純組合的 alu 進位鏈多用了幾個 LC）| ✅ |
| v0.11a | 初值：Verilog 與網表 JSON 帶上暫存器初值（`reg q = …`、`init` 屬性）；iCE40 正反器上電為 0，所以初值為 1 的位元反相儲存（反相推進 mux／and／or，保留致能與重置結構）；`equiv` 的 `equiv_induct` 只證歸納步、假設暫存器起點相同，有非零初值時 `auto` 直接用會檢查起點的 `sat -tempinduct`。新範例 `lfsr`（種子 0xACE1）；test.sh 確認初值錯的網表會被駁回 | ✅ |
| v0.15 | iCEBreaker 範例：`examples/uart.lee`（8N1 發送器 `txLogic` 為可重用的 `Build`；`hello` 約每 0.7 秒從 USB 序列埠送出 "Hi from Lee!"，綠燈閃、送出時紅燈亮）與 `examples/icebreaker.pcf`。四個性質（剩餘位元數 ≤ 10、位元計時器 < 位元時間、停止位元與閒置電位就位、字元索引在訊息內）由 `leeda formal` 在歸納長度 1 證明。`fpga --no-reset`：把 `rst` 綁成 0（`Netlist.tie`），正反器從初值開機。UP5K：94 LC、43 MHz（yosys synth_ice40：86 LC、59 MHz），12 MHz 時序通過。`equiv` 改進：有初值時改用 equiv_induct 證明歸納步驟，再以 `sat -seq 1` 證明配對的暫存器初值相同（equiv_induct 不檢查初態）；反相儲存的暫存器（iCE40 初值 1）在等價檢查用的網表中經反相器（`keep`）具名，才能配對。hello 的等價證明從逾時變成數秒。遞增器（計數器的 `q + 1`）也上 SB_CARRY：半加器進位 `co = a·ci`（`I1 = 0`），只取成鏈者、排除全加器內部的 and；修正 `packOrder` 在進位常數輸入時丟掉 LUT 輸入的錯誤（等價檢查抓到的：`idx === 13` 被算成常數 0，模擬測試沒走到）。HX8K：mac 181 → 177 LC、counter 16 → 15；hello 93 LC | ✅ |
| v0.16 | IR 記憶體：`Module.mems`（`Memory`：寬度、深度、依序套用的寫入埠，後者優先；字從 0 開始、不受重置影響，像區塊 RAM）與 `Expr.memRead`。DSL 的 `mem`／`read`／`write` 不再展開成暫存器檔；模擬、IR 的 `Module.step`（字以 `name[i]` 存在環境裡）、Verilog（陣列、`initial` 清零、寫入埠的 `always`）、合成（字變成正反器 `name[i]`，讀取是位址解碼的選擇）都支援；yosys 讀 RTL 時先 `memory` 對映，字的名字與閘網表一致，等價與形式驗證照常。Verilog 的保留字與 `buf[3]` 這類名字改用跳脫識別字 | ✅ |
| v0.16a | 區塊 RAM：記憶體的同步讀取埠（`Memory.reads`，DSL 的 `m.readSync addr`：時脈邊緣取寫入前的字、從 0 開始、不受重置影響），正好是 `SB_RAM40_4K` 256 × 16 模式的行為。iCE40 流程先抽出（`Bram.extract`）只有同步讀取、一個寫入埠、至多 256 字的記憶體：讀取埠變輸入、寫入埠與讀位址變輸出，寫到深度之外的寫入被擋掉；JSON 裡這些腳接到 `SB_RAM40_4K`（每 16 位元、每個讀取埠一顆）。gatesim ice40 帶 RAM 模型；`equiv --arch ice40` 證明 RAM 以外的對映與抽出後的 RTL 等價（RAM 的腳當埠），抽出與 RAM 由模擬檢查，並用 yosys 自己的 `cells_sim.v` 跑 iverilog 對照。`examples/regfile.lee`（RISC-V 暫存器檔 32 × 32、兩個讀取埠）：HX8K 上 4 LC + 4 RAM（全用正反器時 4484 個閘）| ✅ |
| v0.16b | 記憶體初值：`Memory.init`，DSL 的 `memInit name depth width init`（其餘字為 0）。模擬、IR、Verilog（同一個 `initial` 區塊）、合成（字的正反器初值）都支援；沒有寫入埠的記憶體是 ROM，合成成常數（不用正反器）。同步讀取的 ROM 也能進區塊 RAM（寫入埠恆不致能），內容寫進 `SB_RAM40_4K` 的 `INIT_0`…`INIT_F`，以 yosys 的元件模型驗證編碼。`examples/sine.lee`：8 位元相位累加器讀 256 字的正弦表（Bhaskara 整數近似），iCE40 上 8 LUT + 1 個區塊 RAM、101 MHz | ✅ |
| v0.16c | 更深的記憶體：最多 4096 字（位址 9–12 位元）拆成 256 字的庫（`Bram.bank`：寫入依上位位址致能各庫，讀出埠變成存上位位址的暫存器加上選庫的線），再由 `extract` 放進區塊 RAM。`tests/mem.lee` 檢查拆庫後的模組與原本逐週期相同；iCEBreaker 系統改用 4 KiB 記憶體（12 個區塊 RAM），對映後在 yosys 元件模型下的 tx 線仍與模擬相同。`Proof/Bank.lee`（v0.16d）證明拆庫保持語意：任意寫入序列之後，拆庫的記憶體讀出與原本相同；`Bram.bank` 用的位址切片就是 `/ 256`、`% 256`；讀出埠的線（`Bram.pickBank`）取上位位址所指那一庫的字、超過最後一庫時為 0。尚待：`extract` 與整個 `Module.step` 層級的證明 | ✅ |

### M3a RISC-V CPU（從 Lee roadmap1.x 的 v1.8 移交）

分工：ISA 模型 `Models.RiscV`、RISC-V 編譯目標（`lee build --target riscv64`、`RvRun.lee`）、作業系統與端到端定理留在 Lee；硬體 CPU 與其證明在 leeda，以 Lee 撰寫並 `import` Lee 的 `Models.RiscV`（Lee 會整理成可供外部 import 的穩定 API）。`lib/Std/Cpu.lee`、`CpuSpec.lee`、`Hdl.lee` 可參考。需要 Lee 改的（證明工具、效能、API）寫進 `doc/lee-requests.md`。原則：一項功能只在一邊做。

| 版本 | 內容 | 狀態 |
|---|---|---|
| v0.30 | `examples/rv32i.lee`：RV32I 多週期處理器（取指、解碼、執行、記憶體，每指令 3 或 4 週期），1 KiB 記憶體與暫存器檔都是同步讀取的記憶體；`run` 為 0 時經 `prog_*` 載入程式，`ecall`／`ebreak` 停機，非法指令停機並設 `trapped`。測試台 `import Models.RiscV`，同一程式在處理器與 ISA 模型上跑，結束時 pc、停機與 x1…x31 必須相同（加總迴圈、位元組／半字載入儲存與符號延伸、各種 ALU 與移位、函式呼叫與六種分支、非法指令）。HX8K：1577 LUT + 8 個區塊 RAM，1669 LC、24 MHz（yosys：1664 LC、54 MHz）；`equiv --arch ice40` 以 equiv_induct 證明 RAM 以外的對映（87 秒；只剩部分位元的暫存器逐位元配對，`splitnets`）；所有程式在 yosys 的 iCE40 元件模型下以 iverilog 重跑一致；性質由 `leeda formal` 證明。DSL 新增 `readPort`／`readSyncAs`（位址晚於使用處決定的讀取埠）。`test.sh` 對標 `-- leeda: big` 的設計略過平坦閘網表與 ASIC 檢查（記憶體展開成三萬五千個閘）| ✅ |
| v0.30a | 處理器時序：(1) 依深度對映時保留不與 LUT 合併的進位鏈（比較器只用進位輸出；原本為省面積改成 LUT 漣波，16 位元比較深度 15 → 2）；(2) `switch` 的選擇訊號至多 4 位元時建成依位元索引的平衡 mux 樹（k 層，原本每個 case 一層）。rv32i 在 HX8K：LUT 深度 38 → 17，24 → 42.6 MHz，1577 → 1495 LUT、1628 LC（yosys 同一 RTL：1664 LC、54 MHz）。小設計幾乎不變（alu 74 → 77、gcd 90 → 91 LUT）| ✅ |
| v0.30b | 處理器加速：解碼移到 decode 週期、旗標放進暫存器（不在 ALU 前面），寫回改成互斥的 and-or；合成的相等比較改成平衡的 or 樹（`Gates.orTree`，`Proof.Arith` 證明它與原本的鏈相同，`eq_eval` 仍成立），LUT 深度 17 → 11。HX8K 上 43.2 → 49.5 MHz，iCEBreaker 系統 15.9 → 21.8 MHz。順便修正原生建置快取的鍵沒包含 `src/Leeda/Lib`、`src/Leeda/Proof`（改了函式庫卻用到舊的快取） | ✅ |
| v0.30c | 分支路徑縮短：`taken` 由 funct3 的位元解出（比較器進位鏈之後只剩一層 mux），分支目標最後才選（跳躍目標先選好）。HX8K 上 49.5 → 54.7 MHz、1656 LC；同一份 RTL 給 yosys 是 60.3 MHz、1743 LC | ✅ |
| v0.30d | 寫回路徑：加法和、slt 位元、移位結果移出 ALU 的 switch，改由解碼時存好的旗標（`is_add`、`is_slt`、`is_shift`）在寫回的 and-or 最後才併入（進位鏈之後只剩一個 LUT）；三個桶式移位器合成一個右移（左移＝反轉、右移、再反轉，sra 填符號）。HX8K 上 54.7 → 57.0 MHz，1656 → 1433 LC（同一份 RTL 給 yosys：62.8 MHz、1579 LC） | ✅ |
| v0.31 | 定理 ③：CPU 在指令退出時符合 ISA 模型（Burch–Dill flushing），Lee 證明；驗收：`lee-check --show` 列出的公理只有明列的假設 | ⬜ |
| v0.32 | iCEBreaker 上的 RISC-V 系統：處理器與 UART 發送器移入函式庫（`Leeda.Lib.Rv32i` 的 `rv32iCore`，加上 0x1000…0x1FFF 的 I/O 視窗；`Leeda.Lib.Uart` 的 `txLogic`），`Leeda.Lib.Soc` 的 `socWith`（0x1000 送出位元組、0x1004 讀忙碌旗標）與 `helloProg`（用 Lee 的 `Models.RiscV` 組譯）。`examples/soc.lee`：程式放在記憶體初值裡開機，約每秒印出 "Hi from RISC-V!"；UP5K 上 1629 LC、6 個區塊 RAM、15.9 MHz（12 MHz 通過）。`tests/soc.lee` 把模擬的 tx 線解碼回文字；對映後的設計在 yosys 元件模型下逐週期的 tx 與模擬相同（程式由 `INIT_*` 開機）。尚待：實機測試 | 🟡 |
| v0.32a | riscv-tests 的 rv32ui：`tools/rv32ui.sh` 下載 riscv-tests、用 leeda 自己的裸機環境（`tests/riscv/riscv_test.h`，ecall 時 a0 = 0 為通過）組譯，產生 `tests/riscv/rv32ui.lee`；處理器加上記憶體大小參數 `aw`（測試用 4 KiB）。40 個測試全過（`fence`、`fence_i`、`ma_data` 除外），每個也與 `Models.RiscV` 比對 pc 與暫存器；`test.sh` 會跑（`--quick` 略過） | ✅ |
| v0.33 | 周邊（UART、CLINT、PLIC）符合 Lee 的 `models/platform` | ⬜ |
| v0.34 | RV64IMA + Zicsr + S 模式 + Sv39 的管線化 CPU，同樣的退出時符合定理 | ⬜ |

### M4 ASIC 流程（sky130）

| 版本 | 內容 | 狀態 |
|---|---|---|
| v0.12 | 標準元件對映：`Leeda.Liberty` 讀 Liberty（不論排版；每個元件的面積、腳位、輸出函數直接算成真值表、`ff` 群組）；`Leeda.Asic` 以 LUT 對映的 cut 列舉為基礎，cut 的真值表對到元件函數的任一腳位排列，追蹤每個節點的正反兩種極性（元件可讀反相的葉、可算補數，反相器在兩者間轉換，讓 nand／nor／aoi／oai 派上用場），面積流選擇，兩種極性都被用到的節點改成一個元件加反相器；`s ? b⊕y : b → b ⊕ (s∧y)` 的改寫（加法器外的保持路徑變成閘控進位）；函式庫缺 xor／mux 時先拆成 and／or／not。SKY130 hd 子集放在 `pdk/sky130hd/`（Apache-2.0，取自 rueda）。`leeda asic`（元件表、面積、`-o` 結構化 Verilog、`--lib`）、`gatesim sky130`（每個實例由元件自己的函數重建）、`equiv --arch sky130`（yosys 以 `read_liberty` 讀同一個 Liberty 建模，獨立於 leeda 的函數剖析）。面積（µm²，leeda／yosys `synth; dfflibmap; abc -liberty`）：counter 357/293、lfsr 678/551、fifo 1949/1573、gcd 2407/2011、mac 3167/2897、alu 1229/724、shifter 1089/673；差距主要在 mux 樹（ABC 用 a22oi＋nand 分解，leeda 的單一 cut 只能對到 mux2）| ✅ |
| v0.12a | ASIC 面積：對映前把 xor 與 mux 拆成 and／or／not，cut 仍會在划算時找回 xor2、mux2，也能找到 a22oi／o22ai／nand 的組合（mux 樹小很多）。面積（µm²，leeda／yosys+abc）：counter 357/293、lfsr 576/551、fifo 1660/1573、gcd 1973/2011、mac 2918/2897、alu 1018/724、shifter 783/673 | ✅ |
| v0.13 | 靜態時序分析：Liberty 讀入每個腳位的電容與 `timing` 群組（NLDM 表：cell_rise／cell_fall、rise／fall_transition、setup 約束）；`Leeda.Sta` 以負載（扇出腳位電容和）與輸入斜率雙線性內插（表外線性外插）延遲與輸出斜率，沿拓撲序傳播到達時間，起點是輸入與正反器 CLK→Q，終點是輸出與正反器 D（加 setup）。上升／下降取較差者（保守上界），無導線、理想時脈。`leeda sta`、`leeda asic --sta`、網頁 ASIC 分頁附時序報告。SKY130 tt：counter 747 MHz、lfsr 795 MHz、fifo 468 MHz、gcd 167 MHz、mac 158 MHz；alu 組合 3.10 ns。未與 OpenSTA 對照（未安裝）| ✅ |
| v0.18 | OpenROAD 流程（需安裝 OpenROAD，先問使用者）：佈局、CTS、繞線、GDS；或仿 rueda 自己的擺置繞線 | ⬜ |
| v0.19 | 功耗估計、DRC/LVS（KLayout） | ⬜ |

### M5 網頁介面

仿 rueda 的 `web/`（TypeScript IDE，`/Users/Shared/ccc/project/rust/rueda/web`）修改：編輯 `.lee` 設計、按鈕執行
sim / synth / equiv / gatesim、波形檢視（VCD）、網表統計與電路圖。

| 版本 | 內容 | 狀態 |
|---|---|---|
| v0.10 | `leeda serve`（`web/serve.py`：Python 標準函式庫的本機伺服器，只聽 127.0.0.1、只收 JSON、檢查 Host，一次跑一個設計；Lee 還沒有 socket）＋ 單頁介面（沿用 rueda 的深色主題與「左原始碼、右結果」版面）：範例選單、編輯器（行號、縮排、修改存在瀏覽器）、檢查／模擬／Verilog／合成／閘級模擬／等價／FPGA 按鈕、測試與頂層選單、iCE40 晶片選單、錯誤位置可點、SVG 波形（縮放、hex/dec/bin）、網表與 FPGA 元件統計、產出檔下載（.vcd、.v、.json、.asc、.bin）；`web/test.py` 走過 API | ✅ |
| v0.20 | 瀏覽器內執行：Lee 編譯到 WebAssembly 後（需 Lee 支援，見 lee-requests），不需要伺服器 | ⬜ |

### M6 之後（仿 rueda）

- `leeda emu`：設計編譯成快速模擬器（Lee 原生碼，`lee build`），像 verilator / veryl-emu。
- `leeda init`：新專案範本；更完整的 `leeda check`（未驅動的訊號、組合迴路、未使用的輸入）。
- 階層：模組實例化（目前每個設計是一個平坦模組；產生器函式可以組合，但沒有 Verilog 階層）。
- 高階合成：Lee 函式／狀態機 → FSM + 資料路徑（仿 Fluxa）。
- 處理器：見 M3a。
- ECP5（nextpnr-ecp5，未安裝）、虛擬開發板。

## 對 Lee 的需求

leeda 需要 Lee 提供、目前以 workaround 處理的事項記在 [lee-requests.md](lee-requests.md)。
