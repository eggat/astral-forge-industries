# 安全審查與維護紀錄

審查日期：2026-12-25（UTC）。範圍為此專案的自訂前端、本機 Node.js 伺服器、實際使用的 Three.js 與字型、瀏覽器草稿、TXT 匯出，以及 GitHub Pages 發布設定。

網站為公開的靜態配置工具，沒有帳號登入、資料庫、付款或自動傳送 Discord 的後端。引導中的 Discord 上傳由使用者自行完成。

## 已修補與加強

| 項目 | 檢查結果與處理 | 驗證方式 |
| --- | --- | --- |
| 正式站 CSP | 舊防護只存在於本機回應標頭。HTML 現在含有正式站也能執行的 CSP，限制同源腳本、樣式、圖片與字型，禁止行內腳本、行內樣式、表單送出、框架及網路連線。 | 真實瀏覽器驗證注入腳本、事件屬性、行內樣式與對外 fetch 都被 CSP 阻擋。 |
| 外部字型與資源完整性 | 移除執行時的 Google Fonts 請求；字型自行提供並保留授權。HTML 的 JS/CSS 使用 SHA-384 SRI；建置時核對第三方檔案校驗資料。 | 瀏覽器正常使用沒有跨站資源請求；建置與測試核對實際公開檔案。 |
| HTML 輸出 | 附魔名稱、說明、詳細資料、屬性標籤與紋樣文字在 HTML 插值處進行編碼。 | 在真實元件加入帶有 HTML 標記與引號的測試文字，確認只顯示文字、不建立對應 DOM。 |
| 草稿驗證 | 僅接受已知裝備、材質、紋樣與附魔；識別碼限制字元並去除重複。數量限正整數及安全整數範圍，衝突與不適用的附魔不載入。 | 畸形 JSON、陣列、繼承屬性名稱、惡意識別碼、無效數量與衝突附魔測試。 |
| 資源耗盡 | 草稿解析前限制為 512 Ki 個 UTF-16 字元，每張清單最多 100 種配置，每件附魔輸入檢查量有上限；搜尋最多 120 字。相同配置可使用數量欄位。 | 超大草稿及 1,000 筆配置測試；正常配置與報價回歸檢查。 |
| TXT 文字混淆 | 從草稿讀入的清單名稱會移除換行、控制字元及雙向文字控制字元，避免在標題內插入假的總額行。 | 控制字元與換行單元測試。 |
| 預覽資料 | 預覽事件只接受最多四個不重複的已知盔甲部位與既定材質路徑。 | 路徑字串、超量部位與空事件無法觸發材質請求或改動預覽。 |
| 本機伺服器 | 預設僅監聽 loopback。檔案使用明確白名單，拒絕陌生 Host、跨站 Origin、跨站資源請求、寫入方法、非空請求內容、畸形路徑、符號連結與目錄連結，並設定請求／標頭限制。 | 以本機 HTTP 測試確認狀態碼與回應內容；不對第三方網站進行測試。 |
| 安全標頭 | 本機回應設定 nosniff、no-referrer、DENY、frame-ancestors、CORP、COOP 與 Permissions-Policy。正式站透過 HTML 提供 CSP 與 no-referrer。 | HTTP 標頭檢查與正式頁面瀏覽器驗證。 |
| 發布範圍 | Pages 改由 `main:/docs` 發布。建置只複製明列的公開檔案；發現意外公開檔案或連結時停止，不遞迴刪除工作區。PDF 與既有私密資料目錄排除於版本追蹤。 | 公開檔案與來源逐位元組比對；正式網址下的伺服器、測試、PDF、設定檔應回傳 404。 |
| 相依套件 | Three.js 0.188.0 核對官方 npm tarball 完整性及實際程式、授權內容；OSV 查詢未回報該版本的已知漏洞。加入套件鎖定檔及 GitHub 漏洞警示追蹤。 | `node scripts/audit-dependencies.mjs`；結果依查詢時間而定，不代表未來不會新增漏洞。 |

## 驗證

```sh
node scripts/build-site.mjs
node --test scripts/security.test.mjs
node scripts/audit-dependencies.mjs
```

- 17 項持續性安全測試：草稿輸入、檔案存取、路徑、Host、Origin、方法、連結、標頭、公開檔案與 SRI。
- 14 項真實瀏覽器安全檢查：CSP 實際阻擋、文字編碼、外部請求、材質路徑、完整預覽與實際 TXT 下載。
- 71 項既有功能回歸：清單彈窗、每件裝備的完整內容、編輯所屬物品、隱藏部位、價格、草稿、下載，以及 280～1440px、手機橫向版型。

瀏覽器測試使用專用、僅監聽 loopback 的 Edge／Chrome CDP 實例（預設 9339，`TEST_CDP_PORT` 可覆寫），自行建立隔離的暫存瀏覽環境，不修改一般使用者的瀏覽器資料：

```sh
node scripts/browser-security-test.mjs http://127.0.0.1:4174/
node scripts/browser-security-test.mjs https://eggat.github.io/astral-forge-industries/
```

## 仍需注意的架構限制

1. **TXT 與報價皆可由使用者修改。** 網站沒有可信任後端，也沒有收款驗證。商家收到檔案後必須核對品項、附魔適用性、五項限制、數量及價目表，不可僅信任檔案中的總額。若未來需要自動採信報價，需由受控的伺服器重新驗算。
2. **GitHub Pages 不執行本機 `server.js`。** 目前正式站強制 HTTPS，平台回應包含 HSTS。CSP 的 `frame-ancestors` 無法透過 HTML meta 生效；X-Frame-Options、nosniff、Permissions-Policy 等自訂回應標頭也不能靠放置 `_headers` 檔在此部署上取得。完整的回應標頭與可靠的防嵌入保護需要可設定標頭的主機或反向代理；本次沒有假裝已在 Pages 啟用這些標頭。[MDN：frame-ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors)
3. **瀏覽器本機與維護者權限仍是信任邊界。** 草稿不含登入憑證，僅保存在目前瀏覽器；有本機或同源腳本權限的人可以改寫它。程式與校驗資料都在同一公開儲存庫，SRI 可檢查檔案是否符合 HTML，但不能抵抗同時控制 HTML、程式與儲存庫的攻擊者。

本次結果不構成「永久沒有漏洞」的保證。每次修改程式、相依套件或部署方式後，應重新建置、測試與檢查警示。

參考：[MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)、[MDN style-src-attr](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/style-src-attr)、[Three.js 安全通報](https://github.com/mrdoob/three.js/security)、[OSV](https://osv.dev/)。
