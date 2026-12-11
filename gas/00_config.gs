/**
 * コミケ買い物管理 試作版 v2（GAS API）
 *
 * ※ Code.gs は gas/ フォルダの .gs をつなげて自動で作っている（node tools/build-gas.js）。
 *    直すときは gas/ の中を直して作り直す。GASに貼るのは Code.gs（1ファイル）のまま
 *
 * - 画面（index.html）は GitHub Pages に置き、このGASはデータの受け渡しだけを行う
 * - ログインは Discord（identify）。「メンバー」シートの Discord ID で誰かを判定する
 *
 * スクリプトプロパティ
 *   SPREADSHEET_ID         … 接続先スプシ（setupPrototype が自動で入れる）
 *   DISCORD_WEBHOOK_URL    … チャンネル通知用 Webhook URL
 *   DISCORD_BOT_TOKEN      … 依頼者へのDM通知用 Bot のトークン（なければWebhookでメンション）
 *   NOTIFY_DONE            … "1" で「購入完了」もチャンネルに通知
 *   NOTIFY_REQUESTER_DONE  … "1" で「購入完了」も依頼者にDM（既定は完売・一部・買わないのみ）
 *   OSHI_FOLDER_ID         … お品書き画像の保存先フォルダ（初回アップロード時に自動作成）
 *   LIST_FOLDER_ID         … 「リスト印刷」で作るPDFの保存先フォルダ（初回に自動作成）
 */

const SERVER_VERSION = '1.4'; // 表示用の版。やまの指示があるまで変えない（index.html の APP_VERSION と同じ値にする）
const PROP = PropertiesService.getScriptProperties();
const LOG_SHEET = '当日ログ';
const MEMBER_SHEET = '(幹)メンバー'; // 旧名「メンバー」や、名前に「メンバー」を含むシートも探す（memberSheet_）
const ORDER_SHEET = '並び順';
const GUIDE_SHEET = '案内';
const POST_SHEET = '投稿';
const HANDOVER_SHEET = '受け渡し';
const BANK_SHEET = '銀行';
const WISH_SHEET = 'リクエスト';
const SHUTTER_SHEET = '抽出';
const SHUTTER_HEADER = ['日', 'ホール列', '並ぶ人', '前後', '初手', '整列時刻', '放出時刻', '記録者'];
const SHUTTER_LINES = ['東1右', '東1左', '東2右', '東2左', '東3右', '東3左', '東7右', '東7中', '東7左', '西右', '西左', '南2右', '南2左'];
// 「欲しい！」の受付締め切り：各日の前日のこの時刻（日本時間）まで。
// スクリプトプロパティ WISH_DEADLINE_TIME（例 "21:00"）があればそちらを優先
const WISH_DEADLINE_TIME = '21:00';
const EVENT_YEAR = 2026, EVENT_MONTH = 12; // 日別シート名の「29日」などを日付にするための年月
const BANK_BUFFER = 20000;
const MORNING_SHEET = '朝の受付';   // 幹部用：カンパ・通行証の受付（1行＝1日×1人）
const MORNING_HEADER = ['日', '名前', 'カンパ額', '通行証', '完了', '完了時刻', '対応者', 'メモ', '並び'];
const WALLET_SHEET = 'カンパ財布'; // 財布の出入り（合計＝財布の中身）
const WALLET_HEADER = ['日時', '日', '区分', '摘要', '金額', '記録者', '操作ID'];
const BANKTX_SHEET = '銀行授受';   // 精算の支払い・受け取りの記録（双方の確認＋証拠画像）
const BANKTX_HEADER = ['ID', '日時', '日', '名前', '区分', '金額', '方法', '記録者', '証拠(ファイルID)', 'メモ', '確認者', '確認時刻', '状態'];
const REPORT_SHEET = '戻り報告';  // 買い物完了（戻り予定）・受け渡し所に到着 の報告
const REPORT_HEADER = ['日', '名前', '種類', '戻り予定', '時刻', '通知先', 'ひとこと'];
// 通行証＝誰のチケットで入るか（例：やま①・やま②）。メンバー表の「○日目通行証」の値が受付の初期値・候補になる。
// ここは、それ以外にいつも候補に出すもの（スタッフは各自で入場）
const PASS_TYPES = ['スタッフ（各自）'];
const PASS_SHARED_OK = ['スタッフ（各自）', '不要']; // 何人に付いても重複の警告を出さないもの
// 日別シート＝「1日目_29日(火)」の形（「1日目_精算」などは日別シートではない）
// 日別シートは「1日目_29日(火)」「2日目_…」「3日目_…」の3枚だけ（4日目以降・「1日目_精算」などは絶対に扱わない）
const DAY_SHEET_PATTERN = /^([1-3])日目_\d{1,2}日/;
const MAX_DAYS = 3;
// 初期メンバー（setupPrototype・メンバーシート新規作成時のみ使用。以降は「メンバー」シートが正）
const DEFAULT_MEMBERS = ['やま', '銀閣', 'がが', '弟', 'カンタ', 'シキサカス', 'トム', '津野', 'じろ', 'あくあ', 'きつね'];
const RESULT_COLS = ['状況', '実際の価格', '購入数', '移行先', '並び始め', '完了時刻', '更新者', '更新時刻', 'メモ', 'お品書き', '内訳', 'ID'];
const LOG_HEADER = ['日時', '日', '行', '操作', '対象', '実行者', '内容', '前の完了からの分', '並び時間(分)', '操作ID', 'ホール', '配置'];
const CLOSED = ['購入済', '一部', '完売', '買わない'];

// 内部キー → 見出し（1行目の最初の行）。配列は別名
const FIELD_HEADERS = {
  place: '配置', circle: 'サークル名', item: '頒布物', price: '価格',
  total: '合計', amount: '必要金額', buyer: '当日買う人', priority: '優先度', order: '順番',
  note: '備考', hall: 'ホール', type: '種類',
  status: '状況', actualPrice: '実際の価格', qty: '購入数', transfer: ['移行先', '振替先'],
  start: '並び始め', done: '完了時刻', updBy: '更新者', updAt: '更新時刻', memo: 'メモ',
  oshi: ['お品書き', 'おしながき'],
  alloc: '内訳', iid: 'ID',
};
const RESULT_KEYS = ['status', 'actualPrice', 'qty', 'transfer', 'start', 'done', 'updBy', 'updAt', 'memo', 'oshi', 'alloc'];

