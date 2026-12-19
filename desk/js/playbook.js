// The TOEFL iBT (format from 21 January 2026) as a "language": each task has a pattern you can
// drill until it is a reflex. Exam technique per task, the drills that build it, and the key
// points a back-brief (Feynman) should cover. Counts and timings vary between sources; the app
// states only what is stable and points to ETS for the rest.

export const SECTIONS = { G: '全局', R: 'Reading', L: 'Listening', W: 'Writing', S: 'Speaking' };

export const PLAYBOOK = [
  {
    id: 'format', sec: 'G', en: 'The 2026 format', zh: '新制總覽',
    what: '2026 年 1 月 21 日起的新制：四科都換成「短、多、快」的題型；成績改用 1–6 分（0.5 分一級，對應 CEFR），過渡期會同時提供 0–120 對照分。Reading 與 Listening 是多階段適應性測驗：前一段的表現決定下一段的難度。各題型題數與時間，各家說法不一，以 ETS 官網為準。',
    how: [
      '把托福當成一種「語言」：每個題型都有固定的句型與作答流程，練到看到題型就自動反應，不靠臨場思考。',
      '適應性測驗的第一段最關鍵：開頭不搶快，穩穩拿分，才會被送進高難度（高分上限）的第二段。',
      '答錯不倒扣：沒把握也要作答，絕不留白。',
      '題目短而多，時間是按題數算的：卡住就先猜一個、標記、往下走。',
      '1–6 分大致對應 CEFR：6≈C2、5≈C1、4≈B2、3≈B1。把目標分數換成 CEFR，就知道要練到哪個程度的反射。',
    ],
    traps: ['只背技巧不練反射：知道答案但 3 秒內說不出來，考場上等於不會。', '把舊制（長文章、長講座、準備 15 秒再講）的策略搬到新制。'],
    drill: [], coach: 'class',
    key: ['新制題型短而多，靠反射作答', '前段穩，影響後段難度', '不倒扣，不留白', '1–6 分對應 CEFR'],
    ob: '一開始的題目就覺得很難、開始慌', fix: '提醒自己難是正常的：深呼吸一次（4 秒吸、4 秒停），回到題目第一句。',
  },
  {
    id: 'ctw', sec: 'R', en: 'Complete the Words', zh: '補完單字',
    what: '一段學術短文，裡面有些單字只給前半，你要打出後半（C-test）。考的是語境＋字族＋拼字。',
    how: [
      '先把整段讀一遍抓主題，再開始補：語境決定是哪個字、哪個詞性。',
      '看句法位置判斷詞性：冠詞／形容詞後是名詞、be 動詞後常是形容詞或分詞、助動詞與 to 後是原形動詞。',
      '檢查字尾一致：主詞單複數、時態（-ed／-s）、比較級。',
      '拼字要一字不差：平常就要練字族（analyze → analysis → analytical），讓字尾變成反射。',
      '卡住就跳過，整段補完後再回來，常常後文就給了答案。',
    ],
    traps: ['重打已給的前半（只要補後半）。', '形近字：emergence／emergency、economic／economical。', '不規則複數：criteria、phenomena、analyses。'],
    drill: ['tra-wordform'], coach: 'class',
    key: ['先讀全段抓語境', '用句法位置判斷詞性', '字尾與單複數、時態一致', '拼字靠字族反射'],
    ob: '一個字想不出來卡很久', fix: '對自己說「下一個」，先補後面的，最後再回來。',
  },
  {
    id: 'daily', sec: 'R', en: 'Read in Daily Life', zh: '生活閱讀',
    what: '公告、Email、菜單、行程表、社群貼文等短文本，配幾題理解題。考的是快速定位與「條件／例外」。',
    how: [
      '先看題目再掃文：這是找資訊，不是精讀。',
      '鎖定數字、時間、地點、條件與例外（except、unless、only if、instead of）。',
      '用 4 組分類記：誰／何時何地／要做什麼／條件例外（金氏遊戲的分組法）。',
      '「作者為什麼寫這篇」看開頭與結尾。',
    ],
    traps: ['選項把原文換句話說（paraphrase），而照抄原文單字的選項常是錯的。', '把例外當成通則。'],
    drill: ['res-choose'], coach: 'class',
    key: ['先看題目再掃文', '數字時間地點與條件例外', '四組分類記憶', '小心 paraphrase 與照抄陷阱'],
    ob: '細節太多記不住', fix: '把細節丟進 4 個格子：誰、何時何地、要做什麼、條件例外。',
  },
  {
    id: 'academic', sec: 'R', en: 'Read an Academic Passage', zh: '學術短文',
    what: '約 200 字左右的學術短文配幾題（主旨、細節、字彙、推論）。新制文章比舊制短很多，速度和句型辨識更重要。',
    how: [
      '第一句和轉折句（However、Yet、In contrast）決定主旨。',
      '每段讀完用一句話在腦中摘要。',
      '字彙題：把選項代回原句，看意思是否通順。',
      '細節題：定位關鍵字，再比對 paraphrase。',
      'EXCEPT／NOT 題：逐一在原文找，找到就刪。',
    ],
    traps: ['選項說得比原文絕對（always、only、never）。', '內容正確但沒有回答題目的選項。'],
    drill: ['tra-passive', 'exp-academic'], coach: 'class',
    key: ['第一句與轉折句抓主旨', '每段一句話摘要', '字彙題代回原句', '小心絕對語氣的選項'],
    ob: '一個長句看不懂', fix: '先找主詞和動詞，其他都是擴展（就像 Expansion Drill 反過來）。',
  },
  {
    id: 'choose', sec: 'L', en: 'Listen and Choose a Response', zh: '聽句選回應',
    what: '聽一句話（畫面不顯示文字），從選項中選最自然的回應。考的是聽懂意圖與日常語用反射。',
    how: [
      '第一個字決定回應類型：Wh- 問句、Yes/No 問句、陳述句、邀請、抱怨。',
      '正確答案常是「間接回應」：Did you finish? → I just need to proofread it.',
      '刪掉重複原句單字或同音字的選項，那是最常見的陷阱。',
      '想像真人對話：回應要接得上情緒與功能（邀請→接受或婉拒，抱怨→同理或幫忙）。',
    ],
    traps: ['同字／同音陷阱。', '文法正確但答非所問的 Yes/No。'],
    drill: ['res-choose', 'res-tellask'], coach: 'class',
    key: ['第一個字決定類型', '正解常是間接回應', '刪掉重複原字的選項', '回應要接得上功能'],
    ob: '一句沒聽清楚', fix: '不要停在上一題：憑關鍵字和語氣選一個，立刻準備下一題。',
  },
  {
    id: 'convo', sec: 'L', en: 'Conversations & Announcements', zh: '對話與公告',
    what: '校園對話與公告，聽完回答目的、細節、下一步。新制內容較短，但要一次聽到位。',
    how: [
      '開頭 15 秒說目的：為什麼來找教授、公告要大家做什麼。',
      '筆記用 4 欄：目的／問題／解法／下一步。',
      '聽轉折與態度：Actually、Well、I’m not sure that…',
      '數字、時間、地點、條件與例外一定要記。',
    ],
    traps: ['只記到第一個方案，沒聽到後來被推翻。', '把說話者的猜測當成事實。'],
    drill: ['res-choose'], coach: 'class',
    key: ['開頭說目的', '四欄筆記', '聽轉折與態度', '細節與條件'],
    ob: '聽到一半分心', fix: '看筆記的 4 欄，問自己「現在講到哪一欄」，馬上拉回來。',
  },
  {
    id: 'talk', sec: 'L', en: 'Listen to an Academic Talk', zh: '學術講課',
    what: '短的學術講課。考主旨、例子的作用、結構與態度。',
    how: [
      '抓主題句和結構詞：First、Another、As a result、On the other hand。',
      '教授舉例一定是為了說明某個概念：記「例子 ↔ 概念」配對。',
      '筆記用縮寫與符號（↑ 增加、→ 導致、≠ 不同）。',
      '態度題聽語氣：surprisingly、admittedly、the problem is…',
    ],
    traps: ['把例子本身當成主旨。', '選項用了講課裡的術語但意思相反。'],
    drill: ['exp-academic', 'tra-passive'], coach: 'class',
    key: ['主題句與結構詞', '例子對應概念', '縮寫符號筆記', '聽態度語氣'],
    ob: '遇到不懂的術語', fix: '術語通常馬上會被解釋：先寫下發音的大概，繼續聽定義。',
  },
  {
    id: 'build', sec: 'W', en: 'Build a Sentence', zh: '組句',
    what: '對話情境裡，把打散的詞塊排成一句正確的回應；常有一塊多餘的干擾詞。考的是句型反射。',
    how: [
      '先找主詞＋動詞的骨架，再放其他詞塊。',
      '疑問詞在句中＝間接問句，用直述語序：Could you tell me what time it closes?',
      '多出來的 do／does／did、is、to 常是干擾詞。',
      '常考：間接問句、倒裝（Not until…、Rarely…）、假設語氣、被動、關係子句。',
      '排完在心裡唸一遍：順不順靠語感，語感就是練出來的反射。',
    ],
    traps: ['把間接問句排成疑問語序。', '用了干擾詞，留下正確的那塊。'],
    drill: ['tra-embedded', 'tra-inversion', 'tra-conditional'], coach: 'class',
    key: ['先找主詞動詞骨架', '間接問句用直述語序', '找出干擾詞', '常考句型：倒裝、假設、被動'],
    ob: '詞塊怎麼排都怪', fix: '回到骨架：誰做了什麼？先排那兩塊。',
  },
  {
    id: 'email', sec: 'W', en: 'Write an Email', zh: '寫 Email',
    what: '依情境寫一封 Email，要完成題目列出的幾件事；時間短（約 7 分鐘）。',
    how: [
      '結構：稱呼 → 一句說明目的 → 每個要求各一小段 → 感謝與結尾。',
      '題目列的每件事都要做到，漏一件扣很多。',
      '對教授、主管的語氣：I was wondering if you could…／Would it be possible to…',
      '給具體細節（日期、原因、方案），內容才算完整。',
      '最後留 1 分鐘檢查主詞動詞一致與冠詞。',
    ],
    traps: ['語氣太直接（I want you to…）。', '寫很多客套但沒完成任務。'],
    drill: ['sub-wonder', 'exp-email'], coach: 'email',
    key: ['四段結構', '每個要求都要完成', '禮貌請求句型', '具體細節'],
    ob: '一開頭不知道寫什麼', fix: '直接用反射句：Dear …, I’m writing to … — 第一句永遠是目的。',
  },
  {
    id: 'discussion', sec: 'W', en: 'Write for an Academic Discussion', zh: '學術討論',
    what: '教授在課堂討論版提出問題，兩位同學已回覆；你要寫自己的貢獻（約 10 分鐘、100 字以上）。',
    how: [
      '第一句直接表態。',
      '回應同學並推進：While I understand X’s point, … ／ Building on Y’s idea, …',
      '一個理由＋一個具體例子，勝過三個空泛理由。',
      '寫到 100 字以上，最後一句收束立場。',
      '加一個新觀點，不要只重複同學說過的。',
    ],
    traps: ['只重述同學的意見。', 'Although … but … 的中式句型。'],
    drill: ['sub-stance', 'exp-discussion'], coach: 'discussion',
    key: ['開頭表態', '引用同學並推進', '理由加具體例子', '提出新觀點'],
    ob: '想不到例子', fix: '用自己或身邊的人：When my cousin …，具體比真實重要。',
  },
  {
    id: 'repeat', sec: 'S', en: 'Listen and Repeat', zh: '聽句複述',
    what: '聽一句話，原封不動說出來；一組約 7 句，越來越長。考的是聽覺記憶與發音節奏。',
    how: [
      '聽「意群」不是聽單字：把句子切成 2–4 塊。',
      '跟著原句的重音和語調，像唱歌一樣複製。',
      '漏一個字也繼續講完：流暢比停頓重要。',
      '平常用跟讀（shadowing）把記憶廣度練大。',
    ],
    traps: ['逐字翻成中文再說回來，句子一長就斷。', '為了找一個字停下來。'],
    drill: ['exp-academic'], coach: 'class',
    key: ['切成意群', '複製重音語調', '不停頓講完', '跟讀練記憶廣度'],
    ob: '長句只記得開頭', fix: '下一句專注聽「最後一塊」，開口時先抓骨架。',
  },
  {
    id: 'interview', sec: 'S', en: 'Take an Interview', zh: '模擬訪談',
    what: '像線上訪談：一連串問題，沒有準備時間，每題約 45 秒回答。從個人經驗慢慢問到抽象觀點。',
    how: [
      '開口公式：直接回答 → 理由 → 具體例子 → 一句收尾。',
      '第一秒就開口：用反射句起手（Personally, … ／ I’d say …, mainly because …）。',
      '越後面的題目越抽象，要有清楚立場。',
      '講到 40 秒左右收尾，不要被切在半句。',
    ],
    traps: ['沉默太久。', '只講一句就停。', '背稿感太重。'],
    drill: ['res-frames', 'sub-interview', 'res-tellask'], coach: 'interview',
    key: ['回答理由例子收尾', '第一秒用反射句開口', '後面題目要有立場', '40 秒收尾'],
    ob: '題目一出來腦袋空白', fix: '先說反射句「Personally, I’d say …」，嘴巴動起來，想法會跟上。',
  },
  {
    id: 'testday', sec: 'G', en: 'Test day', zh: '考試當天',
    what: '考場流程、噪音與壓力。考場裡別人會同時在講口說題，這正是噪音訓練要接種的壓力。',
    how: [
      '前一晚做睡前回憶，不熬夜：睡眠把當天學的東西搬進長期記憶。',
      '進考場前做 4 分鐘箱式呼吸：清醒但不焦慮。',
      '別人講話時，專注在自己的耳機與題目（你已經在噪音裡練過）。',
      '一題沒做好就放下：適應性測驗看整體，不看單題。',
      '照預演的流程走：報到、試麥、第一題、休息、最後一題。',
    ],
    traps: ['被旁邊考生的聲音打亂。', '一題失誤後在下一題繼續想它。'],
    drill: ['res-tellask'], coach: 'class',
    key: ['睡好比熬夜有效', '考前箱式呼吸', '噪音裡專注自己的題目', '失誤立刻放下'],
    ob: '旁邊的人開始大聲講話', fix: '這就是第 3 階段噪音：把注意力放回耳機裡的聲音和眼前的題目。',
  },
];
export const topicById = id => PLAYBOOK.find(t => t.id === id) || PLAYBOOK[0];

/** Each day has one exam point that the drill, the coach and the back-brief all follow. */
export const ROTATION = ['build', 'interview', 'email', 'ctw', 'choose', 'discussion', 'repeat', 'daily', 'academic', 'convo', 'talk', 'testday'];
export function topicOf(day) {
  const n = Math.round((new Date(day + 'T12:00') - new Date('2026-01-01T12:00')) / 86400000);
  return ROTATION[((n % ROTATION.length) + ROTATION.length) % ROTATION.length];
}
