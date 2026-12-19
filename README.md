# 🐸 青蛙過河

兩個人一起玩的 3D 合作小遊戲（給 4～6 歲小朋友和大人，或兩個小朋友一起玩）。
一個人放 🍃 荷葉，一個人擲骰子幫 🐸 青蛙一步一步走回右岸的家。
純網頁製作，不需要安裝，**加到 iPad 主畫面後可以離線玩**。

## 怎麼玩

1. 第 1、2 回合：🍃 荷葉的人先放兩塊荷葉（俄羅斯方塊的形狀，每塊 4 格，可以轉）。
2. 第 3 回合開始：🐸 青蛙先擲骰子（六面是 1、2、3、1、2、3），骰到幾點就走幾步，一步一格，上下左右都可以。
3. 每一步都要踩在荷葉上；青蛙離開的荷葉會沉下去。
4. 青蛙走完，換 🍃 荷葉的人再放一塊。
5. 走到右邊的 🍄 家就過關！
6. 第 2 關開始有 🪨 石頭（不能放荷葉、青蛙也過不去），還有 🐟 大魚每回合開始前會吃掉一片荷葉。

首頁可以切換「♾️ 不限回合」或「⏳ 有回合限制」。

| 操作 | 平板 | 鍵盤（電腦測試用） |
|---|---|---|
| 選荷葉位置 | 手指點河面 | ↑ ↓ ← → |
| 轉荷葉 | 🔄 轉一轉 | 空白鍵或 R |
| 放荷葉 | ✅ 放在這裡 | Enter |
| 擲骰子 | 🎲 擲骰子 | Enter |
| 青蛙走一步 | 點黃色圈圈 | ↑ ↓ ← → |

## 在 iPad 上安裝（可離線）

1. 用 **Safari** 打開遊戲網址
2. 按「分享」→「加入主畫面」
3. 之後從主畫面的「青蛙過河」圖示打開，沒有網路也能玩

## 存檔

- 每一步都會自動存在這台平板裡，關掉再打開可以「⏩ 繼續玩」
- ☁️ 雲端存檔：大人用 Google 帳號登入一次，過關和離開遊戲時會自動上傳；換一台平板登入同一個帳號就能「從雲端讀取」

## 設定雲端存檔（Firebase，只要做一次）

1. 到 Firebase 控制台建立新專案（不用開 Google Analytics）
2. **Authentication** →「開始使用」→ 登入方式選 **Google** → 啟用
3. **Authentication → 設定 → 授權網域**：加入 `<你的 GitHub 帳號>.github.io`
4. **Firestore Database** →「建立資料庫」→ 選離你近的位置（例如 `asia-east1` 台灣）→ 以「正式版模式」開始
5. **Firestore → 規則**，換成下面這段後按「發布」：

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{uid}/{document=**} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```

6. **專案設定（齒輪）→ 一般 → 你的應用程式** → 新增「網頁」應用程式（`</>`），把出現的 `firebaseConfig` 貼到 `js/cloud.js` 的 `FB_CONFIG`

`firebaseConfig` 是公開的網頁設定，不是密碼；真正保護資料的是第 5 步的安全規則（每個人只能讀寫自己的資料）。

## 更新遊戲（給維護的人）

1. 修改 `js/` 裡的程式
2. 把 `js/version.js` 的 `GAME_VERSION` 和 `sw.js` 的 `CACHE` 改成新的版本號（兩個要一樣）
3. 推送到 `main`，GitHub Pages 大約 1 分鐘後更新
4. 玩家有網路時打開遊戲，首頁會出現「🆕 更新到新版本」

正式上線前，把 `js/main.js` 的 `TEST_UNLOCK_ALL` 改成 `false`（要過前一關才能玩下一關），並在 `js/logic.js` 的 `LEVELS` 補到 8 關。

## 檔案

| 檔案 | 內容 |
|---|---|
| `index.html` | 畫面骨架 |
| `css/style.css` | 畫面樣式 |
| `js/version.js` | 版本號 |
| `js/logic.js` | 遊戲規則：河面大小、荷葉形狀、骰子、青蛙怎麼走、大魚、石頭、關卡設定 |
| `js/scene.js` | 3D 畫面（three.js）：池塘、青蛙、荷葉、魚、動畫 |
| `js/main.js` | 遊戲流程、按鈕、存檔 |
| `js/cloud.js` | Google 雲端存檔（Firebase） |
| `js/sound.js` | 音效 |
| `js/pwa.js`、`sw.js`、`manifest.webmanifest` | 加到主畫面、離線玩、版本更新 |
| `js/lib/three.min.js` | three.js r159（3D 繪圖函式庫，MIT 授權） |
