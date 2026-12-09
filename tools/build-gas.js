#!/usr/bin/env node
// gas/ フォルダの .gs を名前順につなげて、GASに貼り付ける Code.gs を作る。
//   node tools/build-gas.js          … Code.gs を作り直す
//   node tools/build-gas.js --check  … Code.gs が gas/ と同じ内容か確認する（違えば終了コード1）
// GASでは全ファイルが同じ場所で動くので、つなげても動きは変わらない。
// 定数（00_config.gs）を先頭に置くこと：ほかのファイルの冒頭の const が定数を使っているため。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const dir = path.join(root, 'gas');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort();
const out = files.map(f => {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  return s.endsWith('\n') ? s : s + '\n';
}).join('');
const target = path.join(root, 'Code.gs');
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (cur !== out) { console.error('Code.gs が gas/ と違います。node tools/build-gas.js を実行してください'); process.exit(1); }
  console.log(`OK：Code.gs は gas/ の ${files.length} ファイルと同じです`);
} else {
  fs.writeFileSync(target, out);
  console.log(`Code.gs を作りました（${files.length} ファイル・${out.split('\n').length - 1} 行）`);
}
