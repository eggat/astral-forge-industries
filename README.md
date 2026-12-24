# 寰宇星鍛重工

Minecraft 裝備、附魔與盔甲紋樣配置工具。

[開啟網站](https://eggat.github.io/astral-forge-industries/)

- 多件裝備配置、每件最多 5 個特殊附魔。
- 原版與 ExcellentEnchants 附魔分開瀏覽，支援搜尋。
- 在同一個 3D 盔甲座上展示整套盔甲，各部位可獨立設定材質、紋樣與紋樣材質。
- 以維幣計價，包含數量、小計、分類合計與總額，支援下載 TXT。
- 配置保存在目前瀏覽器，不需要登入。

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

盔甲、紋樣與調色盤採用上述版本的原版材質檔；3D 預覽使用網頁的固定姿勢及光照，與遊戲內環境、光影模組或資源包的最終畫面可能不同。
