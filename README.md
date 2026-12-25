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
- 首次進站的四步引導依序介紹選擇物品、點選附魔、每件最多 5 個特殊附魔，以及下載 TXT 後自行上傳至 Discord「寰宇星鍛重工」頻道。可自由前進、返回、跳過或按 Esc 關閉，不必先操作裝備；完成或跳過後不再自動顯示，可從頁尾「使用引導」重新開啟，引導不會修改配置。

## 本機執行

需要 Node.js 24 或更新版本。在專案資料夾執行：

```sh
node server.js
```

開啟 <http://127.0.0.1:4173/>。3D 模組需透過 HTTP 或 HTTPS 載入，請勿直接雙擊 HTML。

## 發布

GitHub Pages 使用 `main` 分支的根目錄發布；`.nojekyll` 讓靜態檔案直接提供服務。將網站更新提交並推送至 `main` 後，GitHub Pages 會重新部署。不需要額外的建置工具或伺服器。

價目表位於 `prices.js`。所有盔甲紋樣模板免費，可使用 10 種紋樣材質（不提供樹脂）；選用模板不會增加總額，也不會阻擋 TXT 匯出。

## 資料與素材來源

- [ExcellentEnchants Wiki](https://nightexpressdev.com/excellentenchants/enchantments/list/)
- [Minecraft Java Edition 26.4.1 資料及材質](https://github.com/misode/mcmeta)
- Minecraft 材質權利屬於 Mojang AB／Microsoft，詳見 [素材說明](assets/minecraft/NOTICE.txt) 與 [Minecraft 使用準則](https://www.minecraft.net/en-us/usage-guidelines)。
- Three.js 的授權保留於 [THREE-LICENSE.txt](vendor/THREE-LICENSE.txt)。

本專案為 Minecraft 社群工具，與 Mojang 或 Microsoft 無關。

盔甲、紋樣與調色盤採用上述版本的原版材質檔。展示採用 Java 版盔甲座預設的手臂與腿部角度，盔甲依各部位的關節轉動，空盔甲座保留原版隱藏木製手臂的樣式。

模型使用中性雙向光，以及原版實體的 0.4 環境光、0.6 漫射光明暗公式，保留像素材質，減少舞台色光與過曝。這是明亮日間的固定展示近似，不會模擬遊戲內時間、天氣、光影模組或資源包。

姿勢與光照參考：[ArmorStand 預設姿勢](https://mc-packet-reference.netlify.app/26.x/source/net/minecraft/world/entity/decoration/armorstand/)、[原版光照公式](https://github.com/misode/mcmeta/blob/26.4.1-assets/assets/minecraft/shaders/include/light.glsl)。
