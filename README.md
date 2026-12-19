# 死神托福 · TOEFL C2

托福 C2 等級的手機複習 App（PWA）：單字、片語、文法、語感四大修練，FSRS 間隔複習，9 個小遊戲，每日提醒。

## 安裝到手機

用手機打開 GitHub Pages 網址：

- **iPhone / iPad**：Safari → 分享 → 「加入主畫面」。從主畫面打開後到「設定 → 提醒」開啟通知（iOS 16.4 以上）。
- **Android**：Chrome → ⋮ → 「安裝應用程式」。

裝好後可離線使用。進度存在手機裡；換裝置請用「設定 → 同步與備份」的備份碼搬家。

## 提醒

- App 通知：Android Chrome 安裝版會在背景定時檢查（Periodic Background Sync）；iPhone 只有在 App 開著或剛切到背景時能準時跳。
- 行事曆提醒（每支手機都可靠）：設定頁可下載 .ics 或加到 Google 日曆。

## 桌面版：死神托福特訓室（`desk/`）

手機版是隨時隨地的輕鬆複習；桌面版是**每天定點操作**的特訓室，把托福當成一門外語來練：

- 定點任務（預設每天 20:00，約 43 分鐘）：箱式呼吸 → 神經預演 → 金氏遊戲（觀察）→ FSI Pattern Drill（3 秒規則＋噪音訓練）→ 金氏遊戲（延遲回報）→ 大聲朗讀＋Listen and Repeat → 外師課 → 回講（費曼）→ 記憶宮殿；晚上再做睡前主動回憶。
- AI 外師：在 Claude 裡打開時，用你自己的 Claude 帳號扮演 Ms. Hart 與 5 位同學，組成 FSI 式的一對六小班；也有一對一對話、Take an Interview、Email 與 Academic Discussion 的批改。沒有 Claude 時改用內建題庫。
- 考試技巧：依 2026 年 1 月 21 日起的新制，每個題型的作答流程、陷阱，以及練到變反射的 Drill。
- 安裝成桌面 App：在 Claude 桌面版打開這個 Artifact →「Install as app」。App 開著時有選單列倒數、Dock 標記與定時通知；也可以下載 .ics 加到行事曆。
- 語音辨識只在 Claude 主視窗或 Chrome 分頁可用；桌面 App 視窗改用「說出口＋自評」或打字。

在本機預覽：`cd desk && python3 -m http.server`，打開 http://localhost:8000 （沒有 Claude 時只有內建題庫）。

## 專案結構

- `desk/`：桌面特訓室（同樣是純 ES modules，Preact + htm）。`js/screens/` 是各畫面，`js/bank.js`、`js/playbook.js` 是原創的 Drill 題庫與考試技巧。
- `public/`：手機 App 本體（純 ES modules，Preact + htm，不需要建置步驟）。GitHub Pages 由 `gh-pages` 分支提供，內容就是這個資料夾。
- `tools/build_vocab.py`：從開放資料產生 `public/data/words.json` 與片語動詞。
- `tools/build_content.py` + `tools/content/*.txt`：原創的文法、語感、學術片語、Complete the Words 短文、Build a Sentence 題目 → `content.json`、`phrases.json`。

## 資料來源與授權

| 來源 | 用途 | 授權 |
|---|---|---|
| [ECDICT](https://github.com/skywind3000/ECDICT) | 中文釋義、音標、詞頻、考試標籤 | MIT |
| [Open English WordNet 2024](https://en-word.net/) | 英文釋義、例句、同義詞、片語動詞 | CC BY 4.0 |
| [Octanove Vocabulary Profile C1/C2、CEFR-J 1.5](https://github.com/openlanguageprofiles/olp-en-cefrj) | CEFR 等級 | CC BY-SA 4.0 |
| [EnglishCue English teaching datasets](https://englishcue.app/datasets) | 慣用語與例句、片語動詞難度（已篩選、改格式） | CC BY 4.0 |
| [NLTK corpora](https://www.nltk.org/nltk_data/)（Brown、ABC、Reuters） | 真實語境例句 | 研究／非商業用途 |
| [Fraunces](https://github.com/undercasetype/Fraunces) | 標題字型 | SIL OFL 1.1 |
| [Preact](https://preactjs.com/) + [htm](https://github.com/developit/htm) | 介面 | MIT |

`public/data/words.json`、`phrases.json` 是以上資料的改作，依 CC BY-SA 4.0 提供。
文法、語感、學術片語、短文與排句題目為本專案原創。題型參照 2026 年 1 月起的新制托福；本專案與 ETS 無關。
