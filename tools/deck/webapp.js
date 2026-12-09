const { THEME, makePres, card, badge, phone, textBlock } = require('./common');
const { applyTheme } = require('/root/.claude/skills/synced/e98d6099-8e91-4718-b94d-af451420af3d_b3922104-f06e-42bd-b1b3-c41661160e08/pptx/scripts/apply_theme.js');
const S = n => `/tmp/deck/shots/${n}.png`;
const { pres, C } = makePres('C109 買い物アプリの使い方');
let sec = '';
const add = (master, s) => { const o = { masterName: master }; if (s) sec = s; o.sectionTitle = sec; return pres.addSlide(o); };
const section = (t) => { pres.addSection({ title: t }); sec = t; };

/* ---------- はじめに ---------- */
section('はじめに');
let s = add('TITLE');
s.addText('C109 買い物アプリの使い方', { placeholder: 'title' });
s.addText('はじめての人向けガイド　／　コミケC109（2026年12月29日〜31日）', { placeholder: 'body' });
s.addNotes('今日は、当日みんなで使う買い物アプリの使い方を説明します。スマホのブラウザで開くだけのアプリで、インストールは要りません。');

s = add('CONTENT');
s.addText('このアプリでできること', { placeholder: 'title' });
[
  ['🛒', '自分の担当が分かる', '誰が・どこで・何を買うかが一覧で出る。行く順に並べ替えもできる'],
  ['✅', '買えたらボタン1つで共有', '「購入完了」「完売」などを押すと、全員の画面にすぐ反映される'],
  ['📍', 'みんなの様子が分かる', '誰がどこまで進んだか、残りが何件かが分かる（イマココ）'],
  ['💴', '受け渡し・精算まで', '戦利品の受け渡しと、銀行（幹部）とのお金のやりとりも記録できる'],
].forEach(([ic, h, b], i) => {
  const x = 0.5 + (i % 2) * 4.6, y = 1.2 + Math.floor(i / 2) * 2.0;
  card(s, C, x, y, 4.4, 1.8);
  s.addText(ic, { x: x + 0.2, y: y + 0.25, w: 0.7, h: 0.7, fontSize: 28, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  s.addText(h, { x: x + 1.0, y: y + 0.2, w: 3.2, h: 0.5, fontSize: 18, bold: true, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
  s.addText(b, { x: x + 1.0, y: y + 0.75, w: 3.2, h: 0.9, fontSize: 14, color: C.text1, margin: 0, valign: 'top', isTextBox: true });
});
s.addNotes('大きく分けて4つのことができます。特に当日は、上の2つ、自分の担当を見ることと、買えたらボタンを押すことが中心です。');

s = add('CONTENT');
s.addText('当日やるのは、この4つだけ', { placeholder: 'title' });
[['1', '「自分」タブを開く', '一番上が次に行くサークル'], ['2', 'サークルをタップ', '頒布物・数・お品書きを確認'], ['3', '結果のボタンを押す', '購入完了／完売／一部だけ など'], ['4', '値段を入れる', '「価格未定」のときだけ']]
  .forEach(([n, h, b], i) => {
    const x = 0.5 + i * 2.3;
    card(s, C, x, 1.5, 2.05, 2.6);
    badge(s, C, x + 0.72, 1.75, 0.6, n);
    s.addText(h, { x: x + 0.05, y: 2.5, w: 1.95, h: 0.75, fontSize: 15, bold: true, color: C.text1, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(b, { x: x + 0.1, y: 3.25, w: 1.85, h: 0.7, fontSize: 13, color: '4B5563', align: 'center', valign: 'top', margin: 0, isTextBox: true });
    if (i < 3) s.addText('›', { x: x + 2.05, y: 2.5, w: 0.25, h: 0.6, fontSize: 28, color: C.accent1, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  });
s.addText('電波がなくても押してOK。スマホに保存され、つながったときに自動で送られます', { x: 0.5, y: 4.45, w: 9.0, h: 0.5, fontSize: 14, color: C.text1, italic: true, margin: 0, isTextBox: true });
s.addNotes('当日覚えることはこの4つだけです。会場は電波が悪いことが多いですが、押した操作はスマホに保存されて、電波が戻ったら自動で送られます。');

s = add('CONTENT');
s.addText('はじめに：ログインする', { placeholder: 'title' });
phone(s, C, S('00_login'), 0.7, 1.15, 4.0);
[['1', 'アプリのURLを開く', 'yamaomr-collab.github.io/C109/（Discordで共有します）'],
 ['2', '「Discordでログイン」を押す', '名前とアイコン以外の情報は取りません'],
 ['3', '一度ログインすれば30日間そのまま', '前日の夜に一度開いておけば、会期中に切れません'],
 ['4', 'ホーム画面に追加しておくと便利', 'iPhoneは共有ボタン →「ホーム画面に追加」']]
  .forEach(([n, h, b], i) => {
    const y = 1.2 + i * 0.98;
    badge(s, C, 3.3, y + 0.05, 0.45, n);
    s.addText(h, { x: 3.95, y, w: 5.6, h: 0.42, fontSize: 16, bold: true, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(b, { x: 3.95, y: y + 0.42, w: 5.6, h: 0.42, fontSize: 13, color: '4B5563', margin: 0, valign: 'top', isTextBox: true });
  });
s.addNotes('まずログインです。Discordのアカウントでログインします。メンバー表に登録されていない人は「幹部に登録をお願いする」ボタンが出るので、押して待っていてください。幹部がアプリで承認すると自動で切り替わります。');

s = add('CONTENT');
s.addText('画面の見方', { placeholder: 'title' });
phone(s, C, S('30_during_mine'), 0.7, 1.1, 4.2);
[['日付', '上の「1日目_29日(火)」で日を切り替え'],
 ['同期', '右上の「同期 17:06」＝最後にサーバーと通信した時刻。未送信があると「未送信 n件」'],
 ['Aa / ⟳更新', '文字の大きさ・明るさの設定／新しい画面に更新'],
 ['段階', '前日まで・当日朝・会期中・買い物後。日付と時刻で自動で切り替わる'],
 ['タブ', '段階ごとに必要なタブだけが並ぶ'],
 ['検索', 'サークル名・配置・頒布物で探せる']]
  .forEach(([h, b], i) => {
    const y = 1.1 + i * 0.68;
    s.addText(h, { x: 3.3, y, w: 1.35, h: 0.58, fontSize: 14, bold: true, color: C.accent1, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(b, { x: 4.7, y, w: 4.9, h: 0.58, fontSize: 13, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
  });
s.addNotes('画面の上の部分です。いちばん大事なのは右上の同期の表示で、「未送信」と出ていたらまだ送れていない操作があるという意味です。電波が戻れば自動で送られます。段階は日付と時刻で自動で切り替わりますが、手で押して切り替えることもできます。');

s = add('CONTENT');
s.addText('4つの段階と、それぞれのタブ', { placeholder: 'title' });
[['前日まで', '準備', ['天気', '依頼物', '画像', '全体', '自分（並び順）', '案内']],
 ['当日朝', '集合〜開場（10:30まで）', ['点呼', '所持金', '受付（幹部）', '自分', 'イマココ', '案内']],
 ['会期中', '買い物（16:00まで）', ['自分', 'チーム', '全体', '画像', 'イマココ', '依頼物', 'ログ']],
 ['買い物後', '受け渡し・精算', ['購入品チェック', '受け渡し', '精算', '自分', 'ログ', '案内']]]
  .forEach(([h, sub, tabs], i) => {
    const x = 0.5 + i * 2.3;
    card(s, C, x, 1.2, 2.1, 3.85, { fill: i === 2 ? 'E7EEFF' : undefined });
    s.addText(h, { x: x + 0.15, y: 1.3, w: 1.8, h: 0.45, fontSize: 18, bold: true, color: C.accent1, margin: 0, isTextBox: true });
    s.addText(sub, { x: x + 0.15, y: 1.75, w: 1.8, h: 0.4, fontSize: 11, color: '4B5563', margin: 0, isTextBox: true });
    s.addText(tabs.map((t, j) => ({ text: t, options: { bullet: { indent: 12 }, breakLine: j < tabs.length - 1, paraSpaceAfter: 3 } })),
      { x: x + 0.1, y: 2.2, w: 1.9, h: 2.75, fontSize: 14, color: C.text1, valign: 'top', margin: 0.05, isTextBox: true });
  });
s.addNotes('段階は4つあって、それぞれ必要なタブだけが出ます。当日、買い物中は「会期中」の「自分」タブだけ見ていれば大丈夫です。');

/* ---------- 前日まで ---------- */
section('前日まで');
s = add('SECTION'); s.addText('前日まで：準備', { placeholder: 'title' }); s.addText('欲しいものを入れて、当日の担当を確認する', { placeholder: 'body' });

s = add('CONTENT');
s.addText('天気と依頼物', { placeholder: 'title' });
phone(s, C, S('10_pre_weather'), 0.6, 1.1, 4.1);
phone(s, C, S('11_pre_req'), 2.75, 1.1, 4.1);
textBlock(s, C, 5.0, 1.1, 4.6, 4.1, null, [
  [{ text: '天気：', options: { bold: true } }, { text: '会場（国際展示場駅）の予報。会期の約2週間前から出る' }],
  [{ text: '依頼物：', options: { bold: true } }, { text: '自分が頼んだものの一覧' }],
  '「代行してくれる人」に、誰が何サークル買ってくれるかが出る',
  '「残り」「完了」で、当日の進み具合も分かる',
  'お品書きの「欲しい！」リクエストの結果もここ',
], { size: 14 });
s.addNotes('前日までの段階では、まず天気と依頼物のタブがあります。依頼物には、自分が頼んだものと、それを誰が買ってくれるかが出ます。当日はここで進み具合も見られます。');

s = add('CONTENT');
s.addText('全体と「自分（並び順）」', { placeholder: 'title' });
phone(s, C, S('12_pre_all'), 0.6, 1.1, 4.1);
phone(s, C, S('13_pre_mine'), 2.75, 1.1, 4.1);
textBlock(s, C, 5.0, 1.1, 4.6, 4.1, null, [
  [{ text: '全体：', options: { bold: true } }, { text: 'その日の全サークル。ホール・配置の順' }],
  [{ text: '自分：', options: { bold: true } }, { text: '自分の担当。「行く順に並び替え」で好きな順に' }],
  'comiket-route（ルート作成サイト）の結果も取り込める',
  'カードの色：黄＝シャッター、橙＝壁、青＝企業',
  '「お品書きを端末に保存」で、圏外でも画像が見られる',
], { size: 14 });
s.addNotes('全体タブはその日の全サークル、自分タブは自分の担当です。前日までに、自分タブで回る順番に並べておいてください。お品書きを端末に保存しておくと、会場で電波がなくても画像が見られます。');

s = add('CONTENT');
s.addText('買いたいサークルリスト（CSV）を取り込む', { placeholder: 'title' });
phone(s, C, S('15_csv'), 0.6, 1.1, 4.1);
[['1', 'Webカタログでお気に入りCSVを書き出す', '「案内」タブの「買いたいサークルリスト（CSV）を取り込む」から'],
 ['2', '取り込む色を選ぶ', 'カタログのチェック色ごとに選べる'],
 ['3', '確認して取り込む', '新しいサークルは行を足し、すでにあるサークルは自分のセルを塗るだけ'],
 ['4', '数量はあとで入れる', '取り込みでは数量は空のまま']]
  .forEach(([n, h, b], i) => {
    const y = 1.1 + i * 0.82;
    badge(s, C, 2.9, y + 0.05, 0.42, n);
    s.addText(h, { x: 3.5, y, w: 6.1, h: 0.38, fontSize: 15, bold: true, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(b, { x: 3.5, y: y + 0.38, w: 6.1, h: 0.38, fontSize: 12, color: '4B5563', margin: 0, valign: 'top', isTextBox: true });
  });
card(s, C, 2.9, 4.45, 6.7, 0.75, { fill: 'FDECEC' });
s.addText([{ text: '配置は「東A01未入力」の形で入ります。', options: { bold: true } }, { text: 'CSVには a/b が無いので、スプシで赤くなったセルを a か b に直してください' }],
  { x: 3.0, y: 4.5, w: 6.5, h: 0.65, fontSize: 13, color: C.text1, margin: 0.05, valign: 'middle', isTextBox: true });
s.addNotes('Webカタログでお気に入りに入れたサークルを、CSVでまとめて取り込めます。自分の分はだれでも、ほかの人の分は幹部が取り込めます。配置の a/b はCSVに入っていないので、「未入力」と入って赤くなります。あとで直してください。');

s = add('CONTENT');
s.addText('優先度のルール', { placeholder: 'title' });
[['S', '1つまで', C.accent4], ['A', '4つまで', C.accent2], ['B', '5つまで', C.accent1]].forEach(([p, n, col], i) => {
  const x = 0.6 + i * 1.75;
  card(s, C, x, 1.2, 1.55, 1.9);
  s.addText(p, { x, y: 1.3, w: 1.55, h: 1.0, fontSize: 54, bold: true, color: col, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  s.addText(n, { x, y: 2.35, w: 1.55, h: 0.55, fontSize: 16, bold: true, color: C.text1, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
});
textBlock(s, C, 0.6, 3.3, 5.1, 1.9, null, [
  '依頼した人ごとに、サークルの数で数えます（1日ごと）',
  '超えると、スプシでその人のセルがオレンジに、アプリの「依頼物」に ⚠️ が出ます',
  '止めはしません。幹部と相談して調整してください',
], { size: 14 });
card(s, C, 6.0, 1.2, 3.6, 4.0, { fill: 'E7EEFF' });
s.addText('当日の回る順番', { x: 6.2, y: 1.3, w: 3.2, h: 0.45, fontSize: 16, bold: true, color: C.text1, margin: 0, isTextBox: true });
s.addText([
  ['S', ''], ['A+++', '委託なし・混雑 高'], ['A++', '委託なし・混雑 中'], ['A+', '委託なし'], ['A', '委託あり'], ['B++ / B+ / B', '同じ考え方'], ['なし', 'いちばん後'],
].map(([a, b], i, arr) => ({ text: b ? `${a}　${b}` : a, options: { breakLine: i < arr.length - 1, paraSpaceAfter: 4 } })),
{ x: 6.2, y: 1.8, w: 3.2, h: 2.6, fontSize: 14, color: C.text1, margin: 0, valign: 'top', isTextBox: true });
s.addText('混雑は過去の混雑記録をAIで判定。優先度の順は超えません', { x: 6.2, y: 4.4, w: 3.2, h: 0.7, fontSize: 11, color: '4B5563', margin: 0, valign: 'top', isTextBox: true });
s.addNotes('優先度は、依頼した人ごとにSは1つ、Aは4つ、Bは5つまでです。超えるとスプシとアプリで警告が出ます。当日の回る順番は、優先度・委託の有無・過去の混雑記録から自動で決まります。混雑していても、優先度の順を飛び越えることはありません。');

s = add('CONTENT');
s.addText('案内タブと見た目の設定', { placeholder: 'title' });
phone(s, C, S('14_pre_guide'), 0.6, 1.1, 4.1);
phone(s, C, S('16_look'), 2.75, 1.1, 4.1);
textBlock(s, C, 5.0, 1.1, 4.6, 4.1, null, [
  [{ text: '案内：', options: { bold: true } }, { text: 'はじめて参加する人へ・全体伝達事項・スケジュール・トラブル時のマニュアル' }],
  '反省点・トラブルもここから送れる',
  [{ text: 'Aa（見た目）：', options: { bold: true } }, { text: '暗い／明るい、文字の大きさ（標準・大きめ・特大）' }],
  '屋外で見づらいときは「明るい」がおすすめ',
  '設定はその端末だけに保存',
], { size: 14 });
s.addNotes('案内タブには、初めての人向けの説明や当日のスケジュールがあります。右上のAaボタンで、画面の明るさや文字の大きさを変えられます。');

/* ---------- 当日朝 ---------- */
section('当日朝');
s = add('SECTION'); s.addText('当日朝：集合〜開場', { placeholder: 'title' }); s.addText('点呼と所持金の確認', { placeholder: 'body' });

s = add('CONTENT');
s.addText('点呼と所持金', { placeholder: 'title' });
phone(s, C, S('20_morning_rollcall'), 0.6, 1.1, 4.1);
phone(s, C, S('21_morning_money'), 2.75, 1.1, 4.1);
textBlock(s, C, 5.0, 1.1, 4.6, 4.1, null, [
  [{ text: '点呼：', options: { bold: true } }, { text: '「起きた」「家を出た」「着いた」を押すだけ' }],
  'みんなの状況が一覧で見える',
  [{ text: '所持金：', options: { bold: true } }, { text: '自分の担当の合計＋予備＝持っていくお金' }],
  '確認したら「もう一度確認して通知する」で幹部に知らせる',
  '幹部は「受付(幹)」でカンパと通行証を確認',
], { size: 14 });
s.addNotes('当日の朝は、起きたら「起きた」、家を出たら「家を出た」を押してください。所持金のタブには、自分が立て替える金額の合計と予備が出ます。足りているか確認して、ボタンを押すと幹部に通知されます。');

/* ---------- 会期中 ---------- */
section('会期中');
s = add('SECTION'); s.addText('会期中：買い物', { placeholder: 'title' }); s.addText('「自分」タブだけ見ればOK', { placeholder: 'body' });

s = add('CONTENT');
s.addText('「自分」タブ：カードの見方', { placeholder: 'title' });
phone(s, C, S('30_during_mine'), 0.6, 1.1, 4.2);
[['種類と場所', '「シャッター 東123 東A01ab」＝種類・ホール・配置'],
 ['サークル名', '太字。その下が頒布物'],
 ['値段と数', '「¥2,000 × 2」＝1個の値段 × 買う数（みんなの合計）'],
 ['状態', '右下。未／並び中／購入済／完売 など'],
 ['担当', '「担当 やま」。分担を移行するとここが変わる']]
  .forEach(([h, b], i) => {
    const y = 1.15 + i * 0.8;
    badge(s, C, 2.85, y + 0.08, 0.4, String(i + 1));
    s.addText(h, { x: 3.4, y, w: 6.2, h: 0.36, fontSize: 15, bold: true, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(b, { x: 3.4, y: y + 0.36, w: 6.2, h: 0.36, fontSize: 13, color: '4B5563', margin: 0, valign: 'top', isTextBox: true });
  });
s.addNotes('自分タブのカードの見方です。上から順に行けばいいように並んでいます。買い終わったカードは下に移るので、いつも一番上が次に行くサークルです。');

s = add('CONTENT');
s.addText('サークルをタップすると：詳細とボタン', { placeholder: 'title' });
phone(s, C, S('31_detail'), 0.6, 1.1, 4.2);
textBlock(s, C, 2.85, 1.1, 3.3, 4.2, '上の部分', [
  '混雑の記録（前回の様子）',
  '写真から／URLから：お品書きを追加',
  '購入数・価格：数や値段が違うときに直す',
], { size: 13, headSize: 15 });
textBlock(s, C, 6.2, 1.1, 3.4, 4.2, 'ボタン', [
  [{ text: '並び始め', options: { bold: true } }, { text: '：列に並んだら（押し忘れてもOK）' }],
  [{ text: '購入完了', options: { bold: true } }, { text: '：予定どおり買えた' }],
  [{ text: '完売 / 一部だけ', options: { bold: true } }, { text: '：買えなかった・少なかった' }],
  [{ text: '未に戻す', options: { bold: true } }, { text: '：押しまちがいを取り消す' }],
], { size: 13, headSize: 15 });
s.addNotes('カードをタップすると詳細が開きます。列に並んだら「並び始め」、買えたら「購入完了」を押します。押しまちがえたら「未に戻す」で元に戻せます。');

s = add('CONTENT');
s.addText('ボタンの選び方', { placeholder: 'title' });
const rows = [
  ['ボタン', 'こんなとき', '通知'],
  ['購入完了', '予定どおり買えた', 'なし'],
  ['一部だけ', '数の制限で、予定より少なくしか買えなかった（誰に何個かも入れる）', 'Discord＋依頼した人'],
  ['完売', '売り切れていた', 'Discord＋依頼した人'],
  ['変更あり', '値段や中身が違うなど、相談したい', 'Discord＋依頼した人'],
  ['後回し', '列が長いので、あとでまた来る', 'なし'],
  ['買わない', '相談の結果、買わないことになった', '依頼した人'],
  ['分担を移行', '混雑などで、ほかの人に任せたい', '任せた相手'],
];
s.addTable(rows.map((r, i) => r.map((c, j) => ({ text: c, options: { bold: i === 0 || j === 0, color: i === 0 ? 'FFFFFF' : THEME.colors.dk1, fill: { color: i === 0 ? THEME.colors.dk2 : (i % 2 ? 'FFFFFF' : 'F2F4FA') } } }))),
  { x: 0.5, y: 1.15, w: 9.0, colW: [1.5, 5.2, 2.3], fontSize: 13, rowH: 0.47, border: { type: 'solid', pt: 0.5, color: 'D5DAE8' }, valign: 'middle', margin: 0.06 });
s.addNotes('どのボタンを押すかの早見表です。完売や一部だけのときは、依頼した人にDiscordで自動で知らせが行きます。迷ったら「変更あり」で相談してください。');

s = add('CONTENT');
s.addText('みんなの様子を見る', { placeholder: 'title' });
phone(s, C, S('32_during_all'), 0.6, 1.1, 4.1);
phone(s, C, S('33_people'), 2.75, 1.1, 4.1);
textBlock(s, C, 5.0, 1.1, 4.6, 4.1, null, [
  [{ text: '全体：', options: { bold: true } }, { text: 'その日の全サークルの状態' }],
  [{ text: 'イマココ：', options: { bold: true } }, { text: '各メンバーが最後に買った場所と、何分前か・残り件数' }],
  '担当が早く終わったら、残りが多い人を手伝いに行こう',
  [{ text: 'ログ：', options: { bold: true } }, { text: '直近の操作の記録' }],
  [{ text: 'チーム：', options: { bold: true } }, { text: '自分のチームの担当（チームがある日だけ）' }],
], { size: 14 });
s.addNotes('イマココタブでは、みんなが最後にどこで買ったかと、残りの件数がわかります。自分の担当が早く終わったら、残りが多い人を手伝ってもらえると助かります。');

s = add('CONTENT');
s.addText('電波が弱いとき', { placeholder: 'title' });
[['📶', 'ボタンはそのまま押してOK', '押した操作はスマホに保存され、つながったら自動で送られる'],
 ['🕒', '右上の「未送信 n件」', '消えれば送信完了。押せばすぐ送り直す'],
 ['⚠️', '「送れなかった操作」の帯', '同じサークルを別の人が先に変えていたとき（競合）。「確認する」から、上書きか取り消しを選ぶ']]
  .forEach(([ic, h, b], i) => {
    const y = 1.2 + i * 1.3;
    card(s, C, 0.5, y, 9.0, 1.1);
    s.addText(ic, { x: 0.7, y: y + 0.2, w: 0.7, h: 0.7, fontSize: 26, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(h, { x: 1.6, y: y + 0.12, w: 7.7, h: 0.42, fontSize: 17, bold: true, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(b, { x: 1.6, y: y + 0.55, w: 7.7, h: 0.45, fontSize: 13, color: '4B5563', margin: 0, valign: 'top', isTextBox: true });
  });
s.addNotes('会場は電波がとても弱くなります。でもボタンはそのまま押して大丈夫です。右上の未送信の件数が消えれば送れています。まれに、同じサークルを別の人が先に変えていると競合として止まるので、そのときは帯の「確認する」から選んでください。');

/* ---------- 買い物後 ---------- */
section('買い物後');
s = add('SECTION'); s.addText('買い物後：受け渡しと精算', { placeholder: 'title' }); s.addText('買った物を確認して、渡して、お金を精算する', { placeholder: 'body' });

s = add('CONTENT');
s.addText('購入品チェックと受け渡し', { placeholder: 'title' });
phone(s, C, S('40_after_check'), 0.6, 1.1, 4.1);
phone(s, C, S('41_after_handover'), 2.75, 1.1, 4.1);
textBlock(s, C, 5.0, 1.1, 4.6, 4.1, null, [
  [{ text: '戻り報告：', options: { bold: true } }, { text: '「買い物完了→戻ります」で戻る時刻を知らせる' }],
  [{ text: '購入品チェック：', options: { bold: true } }, { text: '手元の品物を1つずつ確認してチェック' }],
  '自分の分は「自分で保管」',
  [{ text: '受け渡し：', options: { bold: true } }, { text: '渡したらタップで「渡した」。もう一度押すと取り消し' }],
  '「受け取る」で、自分の品物を誰が持っているかが分かる',
], { size: 14 });
s.addNotes('買い物が終わったら、まず戻り報告を押します。受け渡し所に着いたら、手元の品物を購入品チェックで確認してから、受け渡しタブで渡した物をチェックしていきます。');

s = add('CONTENT');
s.addText('精算：銀行（幹部）とのやりとり', { placeholder: 'title' });
phone(s, C, S('42_after_settle'), 0.6, 1.1, 4.2);
textBlock(s, C, 2.85, 1.1, 6.75, 4.2, null, [
  '自分が立て替えた額と、ほかの人が自分の分を立て替えてくれた額の差し引きが出る',
  [{ text: '「銀行に払う」／「銀行から受け取る」', options: { bold: true } }, { text: 'の金額が、そのまま精算の額' }],
  '払ったら「銀行に払った」を押す → 幹部が確認すると ✓ 確認済み',
  'PayPayなどで払ったときは、証拠の画像も付けられる（幹部だけが見られる）',
  '先に払っておく「先払い」もできる',
  '精算は1日ごと',
], { size: 14 });
s.addNotes('精算タブでは、銀行役の幹部に払う額、または受け取る額が出ます。個人同士で計算する必要はありません。払ったらボタンを押して、幹部が確認すると確認済みになります。');

/* ---------- 幹部・困ったとき ---------- */
section('幹部向け・困ったとき');
s = add('CONTENT');
s.addText('幹部だけの機能', { placeholder: 'title' });
phone(s, C, S('50_admin_desk'), 0.6, 1.1, 4.2);
textBlock(s, C, 2.85, 1.1, 6.75, 4.2, null, [
  [{ text: '受付(幹)：', options: { bold: true } }, { text: 'カンパの受け取り・通行証（誰のチケットで入るか）。同じ通行証の重複に ⚠️' }],
  [{ text: 'カンパ財布：', options: { bold: true } }, { text: '入れた・使ったを記録すると、財布の中身が出る' }],
  [{ text: '登録の承認：', options: { bold: true } }, { text: '未登録の人の「登録をお願い」を承認' }],
  [{ text: '欲しい！リクエスト：', options: { bold: true } }, { text: 'お品書きからの追加の希望を承認・見送り（前日21時まで）' }],
  [{ text: '案内の編集・CSVの代理取り込み・優先度超過の一覧（全体タブ）', options: { bold: true } }],
], { size: 14 });
s.addNotes('ここからは幹部向けです。朝の受付でカンパと通行証を確認します。通行証は誰のチケットで入るかで、同じものが重なると警告が出ます。');

s = add('CONTENT');
s.addText('困ったとき', { placeholder: 'title' });
[['ボタンを押しまちがえた', '詳細を開いて「未に戻す」'],
 ['違う物を買った・多く買った', 'まず幹部に報告。ほかに欲しい人を探す'],
 ['画面が古い・おかしい', '右上の「⟳ 更新」。それでもだめなら再読み込み'],
 ['ログインが切れた', '帯の「再ログイン」。未送信の操作は消えない'],
 ['アプリが止まった', '紙のリストとDiscordで、いつものやり方に切り替え']]
  .forEach(([q, a], i) => {
    const y = 1.15 + i * 0.8;
    card(s, C, 0.5, y, 9.0, 0.68);
    s.addText(q, { x: 0.7, y, w: 3.6, h: 0.68, fontSize: 15, bold: true, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(a, { x: 4.4, y, w: 5.0, h: 0.68, fontSize: 14, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
  });
s.addNotes('困ったときの対処です。アプリが止まってしまったときは、無理に直そうとせず、紙のリストとDiscordでいつもどおりのやり方に切り替えます。');

s = add('TITLE');
s.addText('前日の夜に、一度開いておこう', { placeholder: 'title' });
s.addText('ログイン確認・自分の担当の確認・お品書きを端末に保存　／　分からないことは幹部（銀閣・がが・やま）まで', { placeholder: 'body' });
s.addNotes('最後に、前日の夜に一度アプリを開いて、ログインできるか、自分の担当が並んでいるかを確認しておいてください。お品書きの保存もお願いします。質問があれば幹部まで。');

(async () => {
  const f = process.argv[2] || '/tmp/deck/C109_買い物アプリの使い方.pptx';
  await pres.writeFile({ fileName: f });
  await applyTheme(f, THEME);
  console.log('wrote', f);
})();
