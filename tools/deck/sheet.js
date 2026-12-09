const { THEME, makePres, card, badge, textBlock } = require('./common');
const { applyTheme } = require('/root/.claude/skills/synced/e98d6099-8e91-4718-b94d-af451420af3d_b3922104-f06e-42bd-b1b3-c41661160e08/pptx/scripts/apply_theme.js');
const { pres, C } = makePres('C109 買い物管理スプレッドシートの仕様');
const H = THEME.colors;
let sec = '';
const add = (m) => pres.addSlide({ masterName: m, sectionTitle: sec });
const section = t => { pres.addSection({ title: t }); sec = t; };
const tbl = (s, rows, o) => s.addTable(rows.map((r, i) => r.map((c, j) => ({ text: c, options: { bold: i === 0 || (o.boldFirst && j === 0), color: i === 0 ? 'FFFFFF' : H.dk1, fill: { color: i === 0 ? H.dk2 : (i % 2 ? 'FFFFFF' : 'F2F4FA') } } }))),
  Object.assign({ fontSize: 12, border: { type: 'solid', pt: 0.5, color: 'D5DAE8' }, valign: 'middle', margin: 0.05 }, o));

section('全体像');
let s = add('TITLE');
s.addText('買い物管理スプレッドシートの仕様', { placeholder: 'title' });
s.addText('C109　アプリとスプシの関係・シートの作り・守るルール', { placeholder: 'body' });
s.addNotes('このスライドでは、アプリの裏側にあるスプレッドシートの作りを説明します。主に幹部とスプシを触る人向けです。');

s = add('CONTENT');
s.addText('全体のしくみ：正本はスプレッドシート', { placeholder: 'title' });
[['📱', 'スマホ（アプリ）', 'GitHub Pages の画面。\n押した操作を送る'], ['⚙️', 'GAS（Webアプリ）', 'やまのアカウントで動く。\n読み書き・ログイン・通知'], ['📊', 'スプレッドシート', 'データの正本。\n人もアプリも同じ表を見る']]
  .forEach(([ic, h, b], i) => {
    const x = 0.5 + i * 3.15;
    card(s, C, x, 1.3, 2.75, 2.3, { fill: i === 2 ? 'E7EEFF' : undefined });
    s.addText(ic, { x, y: 1.4, w: 2.75, h: 0.7, fontSize: 30, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(h, { x: x + 0.1, y: 2.1, w: 2.55, h: 0.45, fontSize: 17, bold: true, color: C.text1, align: 'center', margin: 0, isTextBox: true });
    s.addText(b, { x: x + 0.15, y: 2.6, w: 2.45, h: 0.9, fontSize: 13, color: '4B5563', align: 'center', valign: 'top', margin: 0, isTextBox: true });
    if (i < 2) s.addText('⇄', { x: x + 2.75, y: 2.1, w: 0.4, h: 0.6, fontSize: 24, color: C.accent1, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  });
textBlock(s, C, 0.5, 3.85, 9.0, 1.4, null, [
  'アプリで押した内容は、スプシの日別シートの右端の列（状況〜ID）に書き込まれる',
  'スプシで直した内容は、30秒以内に全員のアプリに反映される',
  'ほかに Discord（ログイン確認・通知）、Googleドライブ（お品書き画像）とつながっている',
], { size: 14 });
s.addNotes('アプリはスプシを読み書きしているだけで、データの正本はスプシです。スプシで直せばアプリにも反映されます。');

s = add('CONTENT');
s.addText('シートは2種類：人が使う／アプリ用', { placeholder: 'title' });
card(s, C, 0.5, 1.15, 4.35, 4.1);
s.addText('人が使うシート', { x: 0.7, y: 1.25, w: 4.0, h: 0.45, fontSize: 17, bold: true, color: C.text1, margin: 0, isTextBox: true });
textBlock(s, C, 0.65, 1.75, 4.1, 3.4, null, [
  [{ text: '1〜3日目（日別シート）', options: { bold: true } }, { text: '：買い物リスト' }],
  [{ text: '(幹)メンバー', options: { bold: true } }, { text: '：名前・Discord ID・幹部・チーム・通行証' }],
  [{ text: '精算シート', options: { bold: true } }, { text: '：1日ごとの精算（アプリには出さない）' }],
  [{ text: '通行証関連・スケジュールなど', options: { bold: true } }, { text: '：今までどおり' }],
], { size: 13 });
card(s, C, 5.15, 1.15, 4.35, 4.1, { fill: 'E7EEFF' });
s.addText('アプリ用シート（非表示）', { x: 5.35, y: 1.25, w: 4.0, h: 0.45, fontSize: 17, bold: true, color: C.text1, margin: 0, isTextBox: true });
s.addText('当日ログ・並び順・案内・投稿・受け渡し・抽出・リクエスト・銀行・朝の受付・カンパ財布・銀行授受・戻り報告・お品書き取得', { x: 5.35, y: 1.75, w: 4.0, h: 1.3, fontSize: 13, color: C.text1, margin: 0, valign: 'top', isTextBox: true });
textBlock(s, C, 5.3, 3.1, 4.1, 2.0, null, ['upgradeSheet が作る。ふだんは隠してある', '見たいときは showAppSheets、隠すときは hideAppSheets', '手で書き換えない'], { size: 13 });
s.addNotes('シートは人が使うものと、アプリが使う非表示のものに分かれます。アプリ用のシートは基本的に触らないでください。');

section('日別シート');
s = add('SECTION'); s.addText('日別シート（1〜3日目）', { placeholder: 'title' }); s.addText('買い物リストの本体。シート名は「1日目_29日(火)」の形', { placeholder: 'body' });

s = add('CONTENT');
s.addText('日別シートの列', { placeholder: 'title' });
const cols = [['A', '配置'], ['B', 'サークル名'], ['C', '頒布物'], ['D', '価格'], ['E〜O', 'メンバー（欲しい数）'], ['P', '合計数量'], ['Q', '必要金額'], ['R', '当日買う人'], ['S', '混雑記録'], ['T', '優先度'], ['U', '委託'], ['V', '順番'], ['W', '備考'], ['X', 'ホール'], ['Y', '種類']];
cols.forEach(([c, n], i) => {
  const x = 0.5 + (i % 5) * 1.82, y = 1.15 + Math.floor(i / 5) * 0.95;
  card(s, C, x, y, 1.7, 0.82, { fill: ['T', 'U', 'V'].includes(c) ? 'FFF1D6' : undefined });
  s.addText(c, { x: x + 0.1, y: y + 0.05, w: 1.5, h: 0.32, fontSize: 12, bold: true, color: C.accent1, margin: 0, isTextBox: true });
  s.addText(n, { x: x + 0.1, y: y + 0.37, w: 1.55, h: 0.4, fontSize: 13, bold: true, color: C.text1, margin: 0, isTextBox: true });
});
textBlock(s, C, 0.5, 4.05, 9.0, 1.2, null, [
  '右端に、アプリが書く12列（状況・実際の価格・購入数・移行先・並び始め・完了時刻・更新者・更新時刻・メモ・お品書き・内訳・ID）がある。ふだんは非表示',
  'アプリは列を「1行目の見出しの文字」で探す。見出しの名前を変えると動かなくなる',
], { size: 13 });
s.addNotes('日別シートの列です。黄色の3列、優先度・委託・順番が今回新しく整理したところです。アプリは見出しの文字で列を探しているので、見出しの名前は変えないでください。列の位置は動かしても大丈夫です。');

s = add('CONTENT');
s.addText('配置の書き方とセルの色', { placeholder: 'title' });
textBlock(s, C, 0.5, 1.15, 4.3, 4.1, '配置（A列）', [
  '地区＋ブロック＋番号＋a/b（例：東A01ab、西あ26b、企業1343）',
  'a/b は小文字。どちらの机かが分からないと迷う',
  'CSVで取り込んだ行は「東A01未入力」になる → a か b に直す',
], { size: 13 });
[['FFE68A', '黄色（配置）', 'シャッターサークル'], ['EA9999', '赤（配置）', '「未入力」が残っている（a/b を直す）'], ['F9CB9C', 'オレンジ（メンバー）', 'その人の優先度が上限を超えている'], ['CFE2F3', '薄い青（メンバー）', 'CSV取り込みで依頼した印（数量はあとで）'], ['D9D9D9', '灰色・赤の塗り', '当日：売り切れ・買い忘れ（人が塗る）']]
  .forEach(([col, h, b], i) => {
    const y = 1.15 + i * 0.8;
    s.addShape('roundRect', { x: 5.1, y: y + 0.08, w: 0.55, h: 0.55, rectRadius: 0.06, fill: { color: col }, line: { color: 'BFC5D6', width: 0.5 }, objectName: 'swatch' });
    s.addText(h, { x: 5.8, y, w: 3.8, h: 0.35, fontSize: 14, bold: true, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(b, { x: 5.8, y: y + 0.35, w: 3.8, h: 0.38, fontSize: 12, color: '4B5563', margin: 0, valign: 'top', isTextBox: true });
  });
s.addNotes('配置はa/bを小文字で書きます。CSVで取り込んだ行はa/bが分からないので「未入力」と入り、赤くなります。赤やオレンジは条件付き書式なので、直せば自動で消えます。');

s = add('CONTENT');
s.addText('優先度・委託・順番（T・U・V列）', { placeholder: 'title' });
tbl(s, [['列', '入れるもの', 'ルール'],
  ['T 優先度', 'S / A / B / なし', '依頼した人ごと・1日ごとに S＝1つ、A＝4つ、B＝5つまで。超えるとオレンジ＋アプリで警告（止めない）'],
  ['U 委託', 'あり / なし', '空白は「あり」とみなす'],
  ['V 順番', '数式で自動', 'S → A+++ → A++ → A+ → A → B++ → B+ → B → なし の記号。アプリはこの順に並べる']],
  { x: 0.5, y: 1.15, w: 9.0, colW: [1.3, 1.7, 6.0], rowH: [0.4, 0.75, 0.5, 0.75], fontSize: 13, boldFirst: true });
card(s, C, 0.5, 3.75, 9.0, 1.5, { fill: 'E7EEFF' });
s.addText([
  { text: '混雑のAI判定：', options: { bold: true, breakLine: true } },
  { text: '混雑記録（S列など）の文章を Claude が読んで、非表示の「混雑判定(AI)」列に 高・中・低・不明＋理由 を書く。V列はこれを見て A+++（高）・A++（中）を決める。混雑が高くても優先度の順は超えない。', options: {} },
], { x: 0.7, y: 3.82, w: 8.6, h: 1.36, fontSize: 13, color: C.text1, margin: 0, valign: 'top', isTextBox: true });
s.addNotes('優先度・委託・順番の3列です。順番は数式で自動で決まり、混雑の判定はAIが過去の記録を読んで入れます。判定し直したいときはチャットで頼んでください。');

s = add('CONTENT');
s.addText('行を足すとき・＜集計＞より下', { placeholder: 'title' });
[['1', '「行を10追加」の行を使う', '「＜集計＞」のすぐ上の行。B列のチェックを入れると、その上に10行増える（書式・数式・集計の範囲もコピー）'],
 ['2', 'アプリが使うのはその行の上まで', '下は人が作った集計の欄。アプリは読まないし書かない'],
 ['3', 'CSV取り込みも同じ場所に足す', 'すでにあるサークルは足さず、依頼した人のセルを塗るだけ']]
  .forEach(([n, h, b], i) => {
    const y = 1.2 + i * 1.3;
    card(s, C, 0.5, y, 9.0, 1.1);
    badge(s, C, 0.75, y + 0.3, 0.5, n);
    s.addText(h, { x: 1.5, y: y + 0.1, w: 7.8, h: 0.42, fontSize: 16, bold: true, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(b, { x: 1.5, y: y + 0.52, w: 7.8, h: 0.5, fontSize: 13, color: '4B5563', margin: 0, valign: 'top', isTextBox: true });
  });
s.addNotes('行が足りなくなったら、集計のすぐ上の「行を10追加」のチェックを入れてください。集計の数式の範囲も自動でのびます。');

s = add('CONTENT');
s.addText('日別シートでやってはいけないこと', { placeholder: 'title' });
[['🚫', '並び替え・フィルタ', '使うなら「フィルタ表示」を作る。並び替えは やま・銀閣 が行う'], ['🚫', '見出し（1行目）の名前を変える', 'アプリが列を見つけられなくなる'], ['🚫', 'ID列を消す・書き換える', '頒布物ごとの固定ID。操作はこのIDで正しい行に届く'], ['🚫', '日別シートを増やす', 'アプリが見るのは「○日目_○日…」の3枚だけ']]
  .forEach(([ic, h, b], i) => {
    const x = 0.5 + (i % 2) * 4.6, y = 1.2 + Math.floor(i / 2) * 2.0;
    card(s, C, x, y, 4.4, 1.8, { fill: 'FDECEC' });
    s.addText(ic, { x: x + 0.15, y: y + 0.2, w: 0.6, h: 0.6, fontSize: 24, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(h, { x: x + 0.85, y: y + 0.2, w: 3.4, h: 0.6, fontSize: 16, bold: true, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(b, { x: x + 0.85, y: y + 0.85, w: 3.4, h: 0.8, fontSize: 13, color: '4B5563', margin: 0, valign: 'top', isTextBox: true });
  });
s.addNotes('やってはいけないことです。特に並び替えとフィルタは、行がずれてアプリの書き込みが止まる原因になります。見たいときはフィルタ表示を使ってください。');

s = add('CONTENT');
s.addText('アプリが書く列（状況〜ID）', { placeholder: 'title' });
tbl(s, [['列', '中身'],
  ['状況', '未 / 購入済 / 一部 / 完売 / 買わない（ここまで完了扱い）/ 後回し / 変更あり'],
  ['実際の価格・購入数', '当日に直した値段・数'],
  ['移行先', '分担を任せた相手'],
  ['並び始め・完了時刻', '待ち時間の記録'],
  ['更新者・更新時刻・メモ', '最後に操作した人と時刻'],
  ['お品書き', '画像のファイルID'],
  ['内訳', '一部だけ買えたときの「誰に何個」'],
  ['ID', '頒布物ごとの固定ID（自動で付く）']],
  { x: 0.5, y: 1.15, w: 9.0, colW: [2.6, 6.4], rowH: 0.44, fontSize: 13, boldFirst: true });
s.addNotes('右端の12列はアプリが書く列で、ふだんは隠してあります。showResultColumns で表示できます。');

section('そのほかのシート');
s = add('CONTENT');
s.addText('(幹)メンバー シート', { placeholder: 'title' });
tbl(s, [['見出し', '中身'],
  ['名前', 'アプリで使う名前。日別シートのメンバーの列と同じ名前にする'],
  ['Discord ID', '数字の文字列。登録のお願いを幹部が承認すると自動で入る'],
  ['幹部', '○ で幹部（受付・承認・案内の編集などができる）'],
  ['1〜3日目参加チーム', '日ごとのチーム。空・N/A はチームなし'],
  ['1〜3日目通行証', '誰のチケットで入るか（やま① など）。朝の受付の初期値']],
  { x: 0.5, y: 1.15, w: 9.0, colW: [2.4, 6.6], rowH: 0.5, fontSize: 13, boldFirst: true });
textBlock(s, C, 0.5, 4.25, 9.0, 1.0, null, ['見出しの文字で列を探すので、列の順番は自由。表を直したら、アプリの「メンバー表を読み直す」（幹部）', 'メンバーから消すと、その人はすぐにアプリを使えなくなる'], { size: 13 });
s.addNotes('メンバー表です。幹部が直接さわる表なので、アプリ用シートと違って隠していません。');

s = add('CONTENT');
s.addText('アプリ用シートの中身', { placeholder: 'title' });
tbl(s, [['シート', '記録されるもの'],
  ['当日ログ', 'すべての操作の履歴（イマココ・振り返りの元）'],
  ['並び順', '各メンバーの「行く順」'],
  ['案内 / 投稿', '案内ページの本文 / 反省点・トラブル報告'],
  ['受け渡し / 抽出 / リクエスト', '「渡した」の記録 / シャッターの抽出 / 欲しい！リクエスト'],
  ['銀行 / 銀行授受', '朝の所持金確認 / 精算の支払い・受け取り（証拠画像は非公開フォルダ）'],
  ['朝の受付 / カンパ財布', 'カンパ額・通行証 / 財布の出入り'],
  ['戻り報告', '点呼・買い物完了・受け渡し所に到着']],
  { x: 0.5, y: 1.15, w: 9.0, colW: [3.0, 6.0], rowH: 0.5, fontSize: 13, boldFirst: true });
s.addNotes('アプリ用シートの一覧です。中身を確認したいときだけ showAppSheets で表示してください。');

section('GASと運用');
s = add('CONTENT');
s.addText('GASを更新するとき（やまだけ）', { placeholder: 'title' });
[['1', 'Code.gs を貼り替えて保存', 'チャットに添付される最新のファイルを全部コピー'], ['2', '必要なら upgradeSheet を実行', '変更履歴に「upgradeSheet を1回」と書いてあるとき'], ['3', 'デプロイを管理 → 新バージョン', 'デプロイはやまだけ（ほかの人だと権限が変わって動かない）']]
  .forEach(([n, h, b], i) => {
    const x = 0.5 + i * 3.05;
    card(s, C, x, 1.3, 2.85, 2.4);
    badge(s, C, x + 1.13, 1.5, 0.6, n);
    s.addText(h, { x: x + 0.1, y: 2.25, w: 2.65, h: 0.65, fontSize: 15, bold: true, color: C.text1, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(b, { x: x + 0.15, y: 2.9, w: 2.55, h: 0.75, fontSize: 12, color: '4B5563', align: 'center', valign: 'top', margin: 0, isTextBox: true });
  });
textBlock(s, C, 0.5, 3.95, 9.0, 1.3, null, [
  '「行を10追加」のチェックはデプロイではなく、エディタに保存されているコードで動く',
  '変更の内容と「GAS更新：要／不要」は CHANGELOG.md に記録している',
], { size: 13 });
s.addNotes('GASの更新はやまだけが行います。貼り替えて、必要ならupgradeSheetを実行して、新バージョンでデプロイ、の3つです。');

s = add('CONTENT');
s.addText('手で実行する関数（よく使うもの）', { placeholder: 'title' });
tbl(s, [['関数', '用途'],
  ['upgradeSheet', '結果列・アプリ用シート・「行を10追加」・色のルールを入れる（何度実行しても安全）'],
  ['showAppSheets / hideAppSheets', 'アプリ用シートを表示 / 非表示'],
  ['showResultColumns / hideResultColumns', '日別シートのアプリ用の列を表示 / 非表示'],
  ['addMemberRun', 'メンバー追加（メンバー表＋日別シートの列）'],
  ['checkTimezone', 'スプシとGASが日本時間か確認'],
  ['fixBlankRows', '足した行の書式・集計の範囲を直す'],
  ['buildReview', '当日ログから「振り返り」シートを作る']],
  { x: 0.5, y: 1.15, w: 9.0, colW: [3.4, 5.6], rowH: 0.47, fontSize: 12, boldFirst: true });
s.addNotes('エディタで関数を選んで実行するものの一覧です。迷ったらupgradeSheetを実行すれば、足りないものが入ります。');

s = add('CONTENT');
s.addText('本番スプシへの切り替え（12/20ごろ）', { placeholder: 'title' });
[['列の並びを試作スプシに合わせる', 'T＝優先度、U＝委託、V＝順番'], ['接続先を本番に変える', 'スクリプトプロパティ SPREADSHEET_ID'], ['upgradeSheet を実行', '結果列・アプリ用シート・トリガー・色のルール。タイムゾーンも確認'], ['混雑判定とV列の数式を入れる', 'Claude に頼む（3日分）'], ['精算シートの数式を反映', 'SETTLEMENT.md の新しい数式を3日分']]
  .forEach(([h, b], i) => {
    const y = 1.15 + i * 0.8;
    s.addShape('roundRect', { x: 0.5, y: y + 0.12, w: 0.4, h: 0.4, rectRadius: 0.05, fill: { color: 'FFFFFF' }, line: { color: H.accent1, width: 1.5 }, objectName: 'checkbox' });
    s.addText(h, { x: 1.1, y, w: 8.4, h: 0.38, fontSize: 15, bold: true, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(b, { x: 1.1, y: y + 0.38, w: 8.4, h: 0.36, fontSize: 12, color: '4B5563', margin: 0, valign: 'top', isTextBox: true });
  });
s.addNotes('本番への切り替えは12月20日ごろの予定です。この順番で進めます。');

s = add('TITLE');
s.addText('スプシはデータの正本', { placeholder: 'title' });
s.addText('並び替えない・見出しを変えない・IDを消さない　／　質問は やま まで', { placeholder: 'body' });

(async () => {
  const f = '/tmp/deck/C109_スプレッドシートの仕様.pptx';
  await pres.writeFile({ fileName: f });
  await applyTheme(f, THEME);
  console.log('wrote', f);
})();
