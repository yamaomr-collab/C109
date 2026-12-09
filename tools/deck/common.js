// 2つのデッキで共通のテーマ・レイアウト・部品
const pptxgen = require('pptxgenjs');

const THEME = {
  name: 'C109 Night',
  headFontFace: 'Yu Gothic',
  bodyFontFace: 'Yu Gothic',
  colors: {
    dk1: '1A1F36', lt1: 'FFFFFF', dk2: '232B52', lt2: 'F2F4FA',
    accent1: '4F7CFF', accent2: 'F5A524', accent3: '2BB673', accent4: 'E5484D', accent5: '8B5CF6', accent6: '6B7280',
    hlink: '4F7CFF', folHlink: '8B5CF6',
  },
};
const HEX = THEME.colors;

function makePres(title) {
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_16x9';
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  pres.title = title; pres.author = 'C109 買い出しチーム';
  const C = pres.SchemeColor;
  pres.defineSlideMaster({
    title: 'TITLE', background: { color: C.text2 },
    objects: [
      { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 1.55, w: 8.8, h: 1.3, fontSize: 40, bold: true, color: C.background1, valign: 'bottom', align: 'left', margin: 0 }, text: '' } },
      { placeholder: { options: { name: 'body', type: 'body', x: 0.6, y: 3.0, w: 8.8, h: 1.0, fontSize: 18, color: 'C9D3F5', valign: 'top', margin: 0 }, text: '' } },
    ],
  });
  pres.defineSlideMaster({
    title: 'SECTION', background: { color: C.text2 },
    objects: [
      { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 2.0, w: 8.8, h: 0.9, fontSize: 36, bold: true, color: C.background1, valign: 'middle', align: 'left', margin: 0 }, text: '' } },
      { placeholder: { options: { name: 'body', type: 'body', x: 0.6, y: 2.95, w: 8.8, h: 0.8, fontSize: 16, color: 'C9D3F5', valign: 'top', margin: 0 }, text: '' } },
    ],
    slideNumber: { x: 9.2, y: 5.2, w: 0.5, h: 0.3, fontSize: 10, color: '9AA6CF' },
  });
  pres.defineSlideMaster({
    title: 'CONTENT', background: { color: C.background1 },
    objects: [
      { placeholder: { options: { name: 'title', type: 'title', x: 0.5, y: 0.3, w: 9.0, h: 0.65, fontSize: 26, bold: true, color: C.text1, valign: 'middle', align: 'left', margin: 0 }, text: '' } },
    ],
    slideNumber: { x: 9.2, y: 5.25, w: 0.5, h: 0.3, fontSize: 10, color: '6B7280' },
  });
  return { pres, C };
}

// 角丸のカード（薄い背景）
function card(slide, C, x, y, w, h, opts = {}) {
  slide.addShape('roundRect', { x, y, w, h, rectRadius: 0.08, fill: { color: opts.fill || C.background2 }, line: { color: opts.line || C.background2, width: 0.75 }, objectName: opts.name || 'card' });
}
// 丸の中の番号・記号
function badge(slide, C, x, y, d, text, color) {
  slide.addShape('ellipse', { x, y, w: d, h: d, fill: { color: color || C.accent1 }, line: { color: color || C.accent1 }, objectName: 'badge' });
  slide.addText(text, { x, y, w: d, h: d, align: 'center', valign: 'middle', fontSize: d > 0.5 ? 18 : 13, bold: true, color: C.background1, margin: 0, isTextBox: true });
}
// スマホ画面のスクショ（枠付き）
function phone(slide, C, img, x, y, h) {
  const w = h * 390 / 844;
  slide.addShape('roundRect', { x: x - 0.06, y: y - 0.06, w: w + 0.12, h: h + 0.12, rectRadius: 0.12, fill: { color: '0E1224' }, line: { color: '0E1224' }, objectName: 'phone-frame' });
  slide.addImage({ path: img, x, y, w, h, altText: 'アプリの画面', objectName: 'screenshot' });
  return w;
}
// 見出し＋本文のテキスト（本文は配列で箇条書き）
function textBlock(slide, C, x, y, w, h, head, lines, opts = {}) {
  const runs = [];
  if (head) runs.push({ text: head, options: { bold: true, fontSize: opts.headSize || 16, color: opts.headColor || C.text1, breakLine: true, paraSpaceAfter: 4 } });
  lines.forEach((l, i) => {
    const o = { fontSize: opts.size || 14, color: opts.color || C.text1, bullet: opts.bullet === false ? false : { indent: 14 }, paraSpaceAfter: 5 };
    if (i < lines.length - 1) o.breakLine = true;
    if (Array.isArray(l)) l.forEach((r, j) => {
      const ro = Object.assign({}, o, r.options || {});
      if (j > 0) delete ro.bullet; // 同じ段落の2つめ以降の文字列には箇条書きを付けない（付けると改行される）
      if (j < l.length - 1) delete ro.breakLine;
      runs.push({ text: r.text, options: ro });
    });
    else runs.push({ text: l, options: o });
  });
  slide.addText(runs, { x, y, w, h, valign: 'top', margin: opts.margin == null ? 0.08 : opts.margin, isTextBox: true, fontFace: undefined });
}

module.exports = { THEME, HEX, makePres, card, badge, phone, textBlock };
