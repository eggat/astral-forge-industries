# 寰宇星鍛重工

Minecraft 裝備、附魔與盔甲紋樣配置工具。

[開啟網站](https://eggat.github.io/astral-forge-industries/)

- 多件裝備配置、每件最多 5 個特殊附魔。
- 原版與特殊附魔分開瀏覽。特殊附魔名稱保留中英對照，效果說明使用繁體中文，TXT 清單同樣保留英文原名；支援英文原名、舊中文譯名與價目表名稱搜尋。
- 在同一個 3D 盔甲座上展示整套盔甲，各部位可獨立設定材質、紋樣與紋樣材質。
- 上方「選擇裝備」用於新增與編輯；紋樣區的部位勾選框只控制盔甲座上的顯示，不會移除裝備或改變報價。
- 裝備清單由頁首按鈕開啟彈窗，可調整數量、檢查小計與總額、匯出 TXT；支援關閉按鈕、Esc 與點擊背景關閉。
- 每件裝備預設展開完整的附魔與紋樣設定，可單獨收合，也可透過清單上方的「全部展開／全部收合」按鈕一次切換；清單內的附魔移除與等級操作分別套用到所屬裝備。
- 捲動配置內容時，桌機將展示區停駐在左側，手機則在頂部保留整套預覽與四向按鈕；橫向螢幕會縮短預覽以保留操作空間。
- 以維幣計價，包含數量、小計、分類合計與總額；下載的 TXT 保留附魔名稱、等級與價格，不包含效果說明。
- 配置保存在目前瀏覽器，不需要登入。
- 店員收到 Discord 的 TXT 後，請從頁尾「收單驗價」或 [官方收單驗價頁](https://eggat.github.io/astral-forge-industries/verify.html) 讀檔，或貼上完整內容。工具會依官方現行價目表重新核算所有單價、小計與總額，拒絕無效配置，列出不同金額；可下載重新核價的清單，舊版 TXT 格式也可讀取。檔案只在目前瀏覽器處理，不會上傳。
- 首次進站的四步引導依序介紹選擇物品、點選附魔、每件最多 5 個特殊附魔，以及下載 TXT 後自行上傳至 Discord「寰宇星鍛重工」頻道。可自由前進、返回、跳過或按 Esc 關閉，不必先操作裝備；完成或跳過後不再自動顯示，可從頁尾「使用引導」重新開啟，引導不會修改配置。

## 本機執行

需要 Node.js 24 或更新版本。在專案資料夾執行：

```sh
node scripts/build-site.mjs
node server.js
```

開啟 <http://127.0.0.1:4173/>。3D 模組需透過 HTTP 或 HTTPS 載入，請勿直接雙擊 HTML。

## 發布

GitHub Pages 使用 `main` 分支的 `/docs` 發布。`docs/` 由白名單產生，只包含網頁、公開資料與素材，不包含本機伺服器、測試、PDF 或設定檔。不要直接修改 `docs/`。

每次修改網站後，先重新產生公開檔案與 SRI 完整性資料，再驗證並提交來源檔及 `docs/`：

```sh
node scripts/build-site.mjs
node --test scripts/security.test.mjs scripts/order-verifier.test.mjs
node scripts/audit-dependencies.mjs
```

上述指令使用 Node.js 內建功能，不需要先安裝 npm 套件。`package.json` 與鎖定檔用來追蹤實際隨站提供的 Three.js 版本，供相依套件安全警示使用。更新版本時，也必須核對並更新 `vendor/` 內的實際檔案、授權及 `vendor/dependencies.json`。

網頁的 CSP 不允許行內腳本、行內樣式或對外連線；動態顏色透過 DOM 的 style 屬性設定。HTML 中的程式與樣式檔使用 SRI，修改這些檔案後務必重新執行建置指令，否則瀏覽器會拒絕不符的檔案。公開檔案清單維護於 `scripts/site-config.cjs` 與 `scripts/public-assets.json`。

本機伺服器預設只綁定 `127.0.0.1`，並限制 Host、Origin、讀取方法、路徑及檔案類型。若明確需要區網服務，可設定 `HOST`，並以 `ALLOWED_HOSTS` 的逗號分隔清單指定允許的主機名稱。

安全檢查範圍、驗證結果及部署限制見 [SECURITY.md](SECURITY.md)。

收單必須以官方驗價工具重新算出的金額及完整品項為準。TXT、截圖和「已驗證」文字本身不是可信憑證；本工具不會自動攔截 Discord 附件，也不會自動傳送訊息。

使用隔離瀏覽器的驗價整合測試：

```sh
node scripts/browser-order-test.mjs http://127.0.0.1:4175/
```

價目表位於 `prices.js`。所有盔甲紋樣模板免費，可使用 10 種紋樣材質（不提供樹脂）；選用模板不會增加總額，也不會阻擋 TXT 匯出。

## 資料與素材來源

- [ExcellentEnchants Wiki](https://nightexpressdev.com/excellentenchants/enchantments/list/)
- [Minecraft Java Edition 26.4.1 資料及材質](https://github.com/misode/mcmeta)
- Minecraft 材質權利屬於 Mojang AB／Microsoft，詳見 [素材說明](assets/minecraft/NOTICE.txt) 與 [Minecraft 使用準則](https://www.minecraft.net/en-us/usage-guidelines)。
- Three.js 的授權保留於 [THREE-LICENSE.txt](vendor/THREE-LICENSE.txt)。
- Noto Sans TC、Pixelify Sans 與 Barlow Condensed 字型隨站提供，SIL Open Font License 保留於 `assets/fonts/`；來源網址與校驗資料保留於 `vendor/dependencies.json`，瀏覽者不會連線到 Google Fonts。

本專案為 Minecraft 社群工具，與 Mojang 或 Microsoft 無關。

盔甲、紋樣與調色盤採用上述版本的原版材質檔。展示採用 Java 版盔甲座預設的手臂與腿部角度，盔甲依各部位的關節轉動，空盔甲座保留原版隱藏木製手臂的樣式。

模型使用中性雙向光，以及原版實體的 0.4 環境光、0.6 漫射光明暗公式，保留像素材質，減少舞台色光與過曝。這是明亮日間的固定展示近似，不會模擬遊戲內時間、天氣、光影模組或資源包。

姿勢與光照參考：[ArmorStand 預設姿勢](https://mc-packet-reference.netlify.app/26.x/source/net/minecraft/world/entity/decoration/armorstand/)、[原版光照公式](https://github.com/misode/mcmeta/blob/26.4.1-assets/assets/minecraft/shaders/include/light.glsl)。
