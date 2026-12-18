# 死神托福 · TOEFL C2

托福 C2 等級的手機複習 App（PWA）：單字、片語、文法、語感四大修練，FSRS 間隔複習，9 個小遊戲，每日提醒。

其他功能：

- **A–Z 總單字表／總片語表**：近一萬個字依字母排列，右側字母索引可拖曳、打字首直接跳；可依等級和學習狀態篩選，「遮中文」自我測驗，會記得上次看到哪。
- **考前步調**：在設定填考試日期後，會算出照目前每日新卡量考前學得完多少，並給建議值；考前 7 天自動只複習。
- **實力檢測（遊戲頁）**：B2 → C1 → C2 三關，答錯倒扣 1/3、可選「不知道」，一關沒過就停在那一級，粗估 CEFR 等級與新制托福 1–6 分對照。只測字彙、文法、語感與閱讀補字。

## 安裝到手機

用手機打開 GitHub Pages 網址：

- **iPhone / iPad**：Safari → 分享 → 「加入主畫面」。從主畫面打開後到「設定 → 提醒」開啟通知（iOS 16.4 以上）。
- **Android**：Chrome → ⋮ → 「安裝應用程式」。

裝好後可離線使用。進度存在手機裡；換裝置請用「設定 → 同步與備份」的備份碼搬家。

## 提醒

- App 通知：Android Chrome 安裝版會在背景定時檢查（Periodic Background Sync）；iPhone 只有在 App 開著或剛切到背景時能準時跳。
- 行事曆提醒（每支手機都可靠）：設定頁可下載 .ics 或加到 Google 日曆。

## 專案結構

- `public/`：App 本體（純 ES modules，Preact + htm，不需要建置步驟）。GitHub Pages 由 `gh-pages` 分支提供，內容就是這個資料夾。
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
