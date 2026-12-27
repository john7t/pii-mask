// PII detection rules over OCR lines. Pure functions, unit-testable.
// Each detection: {type, label, value, box:{x0,y0,x1,y1}}
// Masking rule: name/id/email/plate/taxid/lineid keep first char;
// phone keeps first 4 digits, masks the last 6 digits;
// address/birthday/bank masked fully (bank keeps last 4 visible? no: full).

const SIMP = {张:'張',黄:'黃',吴:'吳',彦:'彥',桥:'橋',预:'預',详:'詳',额:'額',联:'聯',络:'絡',话:'話',号:'號',顶:'項',备:'備',讯:'訊',单:'單',员:'員',帐:'帳',户:'戶',证:'證',码:'碼',车:'車',统:'統',编:'編',师:'師',务:'務',间:'間',时:'時',点:'點',这:'這',个:'個',们:'們',为:'為',与:'與',对:'對',开:'開',关:'關',门:'門',问:'問',题:'題',简:'簡',体:'體'};
export const norm = s => s.replace(/\s+/g, '').replace(/./g, c => SIMP[c] || c);

const SURNAMES = '王李張劉陳楊黃周吳徐孫胡朱高林何郭馬羅梁宋鄭謝韓唐馮于董蕭程曹袁鄧許傅沈曾彭呂蘇盧蔣蔡賈丁魏薛葉閻余潘杜戴夏鍾汪田任姜范方石姚譚廖鄒熊金陸郝孔白崔康毛邱秦江史顧侯邵孟龍萬段雷錢湯尹黎易常武莫賀賴龔文';
const EXCLUDE = new Set(['金額','合計','總計','項目','時間','日期','服務','備註','資訊','詳情','名單','會員','預約','付款','銀行','帳號','地址','電話','手機','姓名','老師','客戶','資料','訂單','編號','狀態','類型','數量','單價','折扣','優惠','活動','行程','地點','費用','報名','繳費','分組','調查','點歌','烤肉','火鍋','溫泉','旅遊','公司','門市','櫃台','系統','管理','設定','通知','公告','手套','團購','請假','排班','薪資','支數','牌位','房間','床位','車位','座位','桌號','房號']);

function charW(c) {
  if (/[\u4e00-\u9fff]/.test(c) || '，。：；／'.includes(c)) return 1.0;
  if (/\d/.test(c)) return 0.56;
  if (/[A-Z]/.test(c)) return 0.72;
  if (/[a-z]/.test(c)) return 0.55;
  if ('-.,'.includes(c)) return 0.32;
  if (c === '@') return 0.95;
  return 0.6;
}

// box covering t[start..end) inside OCR line bbox, by weighted char widths.
// keepChars: leave that many leading chars of the value unmasked.
// safety: expand right by ~1 CJK char so the last glyph never peeks out.
function subBox(t, bb, start, end, keepChars) {
  const weights = [...t].map(charW);
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const w = bb.x1 - bb.x0, unit = w / total;
  const sum = n => weights.slice(0, n).reduce((a, b) => a + b, 0);
  const s = Math.min(start + keepChars, end);
  return {
    x0: bb.x0 + w * sum(s) / total - unit * 0.12,
    y0: bb.y0 - 4,
    x1: bb.x0 + w * sum(end) / total + unit * 1.0,
    y1: bb.y1 + 4,
  };
}

// index in t after the n-th digit at/after start
function afterDigits(t, start, n) {
  let seen = 0;
  for (let i = start; i < t.length; i++) {
    if (/\d/.test(t[i]) && ++seen === n) return i + 1;
  }
  return t.length;
}

const LABELS = {phone:'手機', name:'姓名', name_unlabelled:'姓名', id:'身分證', email:'Email',
  address:'地址', bank:'銀行帳號', taxid:'統編', plate:'車牌', birthday:'生日', lineid:'LINE ID', custom:'自訂詞'};

export function detectPII(lines, customWords = []) {
  const found = [];
  const push = (type, value, box) => {
    if (box.x1 - box.x0 < 8) return;
    // dedupe overlapping same-type
    if (found.some(f => f.type === type && Math.abs(f.box.x0 - box.x0) < 20 && Math.abs(f.box.y0 - box.y0) < 20)) return;
    found.push({type, label: LABELS[type] || type, value, box, enabled: true});
  };

  for (const {text, bbox} of lines) {
    const t = norm(text);
    if (!t) continue;
    let m;
    // phone: mobile + landline; keep first 4 digits, mask last 6
    for (m of t.matchAll(/09\d{2}[-\s]?\d{3}[-\s]?\d{3}|0\d-\d{4}-\d{4}/g)) {
      const keepEnd = afterDigits(t, m.index, 4);
      push('phone', m[0], subBox(t, bbox, keepEnd - 0, m.index + m[0].length, 0));
    }
    for (m of t.matchAll(/[A-Z][12]\d{8}/g))
      push('id', m[0], subBox(t, bbox, m.index, m.index + m[0].length, 1));
    for (m of t.matchAll(/[\w.]+@[\w.]+\.\w+/g))
      push('email', m[0], subBox(t, bbox, m.index, m.index + m[0].length, 1));
    for (m of t.matchAll(/[A-Z]{2,3}-\d{3,4}/g))
      push('plate', m[0], subBox(t, bbox, m.index, m.index + m[0].length, 1));
    for (m of t.matchAll(/\d{12,}/g))
      push('bank', m[0], subBox(t, bbox, m.index, m.index + m[0].length, 0));
    if ((m = t.match(/(?:出生|生日).*?(\d{4}-\d{2}-\d{2})/)))
      push('birthday', m[1], subBox(t, bbox, m.index + m[0].indexOf(m[1]), m.index + m[0].indexOf(m[1]) + m[1].length, 0));
    // bare 8-digit candidate (統編-like), skip if part of longer number/date
    for (m of t.matchAll(/(?<!\d)\d{8}(?!\d)/g))
      push('taxid', m[0], subBox(t, bbox, m.index, m.index + 8, 1));
    // labelled name
    if ((m = t.match(/(?:老師姓名|姓名|客戶|緊急聯絡人|聯絡人|會員姓名)([\u4e00-\u9fff]{2,4})/)) && !EXCLUDE.has(m[1]))
      push('name', m[1], subBox(t, bbox, m.index + m[0].indexOf(m[1]), m.index + m[0].indexOf(m[1]) + m[1].length, 1));
    // inline name: 我是X / 上次是X老師
    if ((m = t.match(/(?:我是|上次是)([\u4e00-\u9fff]{2,3}?)(?:老師|，|,|。|$)/)) && !EXCLUDE.has(m[1]))
      push('name_unlabelled', m[1], subBox(t, bbox, m.index + m[0].indexOf(m[1]), m.index + m[0].indexOf(m[1]) + m[1].length, 1));
    // standalone name unit
    if (new RegExp(`^[${SURNAMES}][\\u4e00-\\u9fff]{1,2}$`).test(t) && !EXCLUDE.has(t))
      push('name_unlabelled', t, subBox(t, bbox, 0, t.length, 1));
    // list row: surname name at line start followed by phone
    if ((m = t.match(new RegExp(`^([${SURNAMES}][\\u4e00-\\u9fff]{1,2})(?=09|0\\d-)`))) && !EXCLUDE.has(m[1]))
      push('name_unlabelled', m[1], subBox(t, bbox, 0, m[1].length, 1));
    // address after label, or city-pattern value
    if ((m = t.match(/(?:地址是?|地址)([\u4e00-\u9fff\d]{6,})/)))
      push('address', m[1], subBox(t, bbox, m.index + m[0].indexOf(m[1]), m.index + m[0].indexOf(m[1]) + m[1].length, 0));
    else if ((m = t.match(/([\u4e00-\u9fff]{2,3}[市縣][\u4e00-\u9fff\d]{4,})/)))
      push('address', m[1], subBox(t, bbox, m.index, m.index + m[1].length, 0));
    // LINE ID standalone handle
    if (/^[a-z][a-z0-9._]{4,}$/.test(t))
      push('lineid', t, subBox(t, bbox, 0, t.length, 1));
    // custom sensitive words
    for (const word of customWords) {
      const w = norm(word);
      if (w.length < 2) continue;
      let idx = t.indexOf(w);
      while (idx >= 0) {
        push('custom', w, subBox(t, bbox, idx, idx + w.length, 1));
        idx = t.indexOf(w, idx + w.length);
      }
    }
  }
  return found;
}
