# 對 Lee 的需求

leeda 開發中遇到、需要 Lee 提供或修正的事項。leeda 目前以 workaround 處理，Lee 改好後再移除。

| # | 需求 | 目前的 workaround |
|---|---|---|
| 1 | `IO.Process.output` 能設定環境變數 | 透過 `env LEE_PATH=… lee run …` 執行 |
| 2 | `IO.Process` 能把子行程的 stdout/stderr 直接接到終端（串流），長時間模擬時才看得到進度 | 子行程結束後才一次印出 |
| 3 | `where` 輔助函式能遞迴呼叫外層函式（互遞迴） | 把輔助函式內聯 |
| 4 | `do` 區塊中對 `String` 的字面值 `match`（`"sim" :: rest`）報 `literal patterns need BEq String` | 改用 `if … == …` |
| 5 | `requires` 必須搭配 `ensures`；只想要前置條件時也得寫一個 `ensures` | 寫一個描述結果的 `ensures` |
| 6 | 動態載入：執行時載入使用者的 `.lee` 設計檔（或 `lee run` 能接受額外的 main 檔） | 把設計檔與產生的 `main` 串成一個暫存檔再 `lee run` |
| 7 | `let x := …` 之後的 `match` 若 `x` 用到被比對的值會報 `the let-bound x depends on the matched value`（`fun` 內的 `let v := fun i => vs.getD i …` 也會） | 把 `match` 抽成獨立函式 |
| 8 | `IO.Process` 能設逾時 | 經 `sh -c 'timeout N …'` |
| 9 | Lee → WebAssembly（網頁介面在瀏覽器內執行 leeda） | 暫用本機伺服器 |
