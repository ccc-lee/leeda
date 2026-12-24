# 對 Lee 的需求

leeda 開發中遇到、需要 Lee 提供或修正的事項。leeda 目前以 workaround 處理，Lee 改好後再移除。

| # | 需求 | 目前的 workaround |
|---|---|---|
| 1 | `IO.Process.output` 能設定環境變數 | ✅ Lee 0.145（`SpawnArgs.env`）；leeda 還在用 `env LEE_PATH=…`，待改 |
| 2 | `IO.Process` 能把子行程的 stdout/stderr 直接接到終端（串流），長時間模擬時才看得到進度 | ✅ Lee 0.145（`IO.Process.exec`）；`leeda serve` 已使用 |
| 3 | `where` 輔助函式能遞迴呼叫外層函式（互遞迴） | 把輔助函式內聯 |
| 4 | `do` 區塊中對 `String` 的字面值 `match`（`"sim" :: rest`）報 `literal patterns need BEq String` | 改用 `if … == …` |
| 5 | `requires` 必須搭配 `ensures`；只想要前置條件時也得寫一個 `ensures` | ✅ Lee 0.145 |
| 6 | 動態載入：執行時載入使用者的 `.lee` 設計檔（或 `lee run` 能接受額外的 main 檔） | 把設計檔與產生的 `main` 串成一個暫存檔再 `lee run` |
| 7 | ✅ Lee 0.145：`let x := …` 之後的 `match` 若 `x` 用到被比對的值會報 `the let-bound x depends on the matched value`（`fun` 內的 `let v := fun i => vs.getD i …` 也會） | 把 `match` 抽成獨立函式 |
| 8 | `IO.Process` 能設逾時 | ✅ Lee 0.145（`timeoutMs`，逾時結束碼 137）；leeda 還在用 `sh -c 'timeout N …'`，待改 |
| 9 | Lee → WebAssembly（網頁介面在瀏覽器內執行 leeda） | 暫用本機伺服器 |
| 10 | `bv_decide`（與 `bool_decide`）保留 `let` 的共用：把網表寫成 `let n5 := n4 != n3 …` 的鏈，共用節點被展開成樹，漣波加法器的進位鏈指數成長（6 位元 > 5 分鐘，16 位元記憶體耗盡）。有了 DAG 版，`leeda prove` 就能對每個設計做 kernel 檢查的 translation validation | 暫停 v0.6；等價由 yosys 檢查 |
| 11 | TCP socket（或簡單的 HTTP 伺服器）：`leeda serve` 能用 Lee 寫，不必經 Python | `web/serve.py`（Python 標準函式庫） |
