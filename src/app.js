import { PaddleOCR } from '@paddleocr/paddleocr-js';
import { detectPII } from './detect.js';

const $ = id => document.getElementById(id);
const statusEl = $('status'), canvas = $('preview'), ctx = canvas.getContext('2d');
let ocr = null, ocrLoading = null;
let img = null;            // ImageBitmap
let detections = [];       // {type,label,value,box,enabled,manual?}
let scale = 1;

function setStatus(s) { statusEl.textContent = s; }
function setBusy(b) { document.body.classList.toggle('busy', b); }

async function getOCR() {
  if (ocr) return ocr;
  if (!ocrLoading) {
    setStatus('首次使用：下載辨識模型中（約 45MB，之後離線可用）…');
    ocrLoading = PaddleOCR.create({
      textDetectionModelName: 'PP-OCRv5_mobile_det',
      textDetectionModelAsset: { url: './models/PP-OCRv5_mobile_det.tar' },
      textRecognitionModelName: 'PP-OCRv5_mobile_rec',
      textRecognitionModelAsset: { url: './models/PP-OCRv5_mobile_rec.tar' },
      ortOptions: { backend: 'wasm', wasmPaths: './ort/', numThreads: 1, simd: true },
    }).then(o => { ocr = o; setStatus('模型就緒（本機辨識，圖片不上傳）'); return o; })
      .catch(e => { ocrLoading = null; throw e; });
  }
  return ocrLoading;
}

async function processBlob(blob) {
  setBusy(true);
  try {
    img = await createImageBitmap(blob);
    detections = [];
    draw();
    const engine = await getOCR();
    setStatus('辨識中…');
    const [result] = await engine.predict(blob);
    const lines = (result.items || []).map(it => {
      const xs = it.poly.map(p => p[0]), ys = it.poly.map(p => p[1]);
      return { text: it.text, bbox: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } };
    });
    const custom = $('customWords').value.split(/[\n,，]/).map(s => s.trim()).filter(Boolean);
    detections = detectPII(lines, custom);
    setStatus(`找到 ${detections.length} 處個資。點框可取消／恢復，拖曳可自己補框，確認後再分享。`);
    draw(); renderList();
    $('exportBar').style.display = 'flex';
  } catch (e) {
    console.error(e);
    setStatus('辨識失敗：' + (e.message || e) + '（第一次需要連網下載模型）');
  } finally { setBusy(false); }
}

function draw() {
  if (!img) return;
  const maxW = Math.min(document.body.clientWidth - 24, 720);
  scale = maxW / img.width;
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  canvas.style.display = 'block';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  for (const d of detections) {
    const b = d.box;
    if (d.enabled) {
      ctx.fillStyle = '#232328';
      ctx.fillRect(b.x0 * scale, b.y0 * scale, (b.x1 - b.x0) * scale, (b.y1 - b.y0) * scale);
    } else {
      ctx.strokeStyle = '#e5484d'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.strokeRect(b.x0 * scale, b.y0 * scale, (b.x1 - b.x0) * scale, (b.y1 - b.y0) * scale);
      ctx.setLineDash([]);
    }
  }
  if (dragBox) {
    ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2;
    ctx.strokeRect(dragBox.x0 * scale, dragBox.y0 * scale, (dragBox.x1 - dragBox.x0) * scale, (dragBox.y1 - dragBox.y0) * scale);
  }
}

function renderList() {
  const el = $('list');
  el.innerHTML = '';
  detections.forEach((d, i) => {
    const chip = document.createElement('button');
    chip.className = 'chip' + (d.enabled ? '' : ' off');
    chip.textContent = `${d.enabled ? '⬛' : '⬜'} ${d.label} ${maskPreview(d)}`;
    chip.onclick = () => { d.enabled = !d.enabled; draw(); renderList(); };
    el.appendChild(chip);
  });
}
function maskPreview(d) {
  const v = d.value;
  if (d.type === 'phone') return v.replace(/\D/g, '').slice(0, 4) + '******';
  if (['address', 'birthday', 'bank'].includes(d.type)) return '全遮';
  return v[0] + '*'.repeat(Math.max(v.length - 1, 1));
}

// tap toggle / drag add manual box
let dragStart = null, dragBox = null;
function pos(e) {
  const r = canvas.getBoundingClientRect();
  const cx = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
  const cy = (e.touches ? e.touches[0].clientY : e.clientY) - r.top;
  return { x: cx / scale, y: cy / scale };
}
canvas.addEventListener('pointerdown', e => { dragStart = pos(e); dragBox = null; });
canvas.addEventListener('pointermove', e => {
  if (!dragStart) return;
  const p = pos(e);
  if (Math.abs(p.x - dragStart.x) > 12 || Math.abs(p.y - dragStart.y) > 12)
    dragBox = { x0: Math.min(dragStart.x, p.x), y0: Math.min(dragStart.y, p.y),
                x1: Math.max(dragStart.x, p.x), y1: Math.max(dragStart.y, p.y) };
  draw();
});
canvas.addEventListener('pointerup', e => {
  if (dragBox) {
    detections.push({ type: 'custom', label: '手動框', value: '', box: dragBox, enabled: true, manual: true });
  } else if (dragStart) {
    const p = dragStart;
    const hit = [...detections].reverse().find(d =>
      p.x >= d.box.x0 - 10 && p.x <= d.box.x1 + 10 && p.y >= d.box.y0 - 10 && p.y <= d.box.y1 + 10);
    if (hit) hit.enabled = !hit.enabled;
  }
  dragStart = null; dragBox = null;
  draw(); renderList();
});

async function exportBlob() {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  g.fillStyle = '#232328';
  for (const d of detections) if (d.enabled)
    g.fillRect(d.box.x0, d.box.y0, d.box.x1 - d.box.x0, d.box.y1 - d.box.y0);
  return new Promise(r => c.toBlob(r, 'image/png'));
}

$('shareBtn').onclick = async () => {
  const blob = await exportBlob();
  const file = new File([blob], 'masked.png', { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file] }).catch(() => {});
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'masked.png'; a.click();
  }
};
$('saveBtn').onclick = async () => {
  const blob = await exportBlob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'masked.png'; a.click();
  setStatus('已下載遮罩圖。原截圖還在相簿裡，記得自行刪除。');
};

$('fileInput').addEventListener('change', e => {
  if (e.target.files[0]) processBlob(e.target.files[0]);
});
$('pickBtn').onclick = () => $('fileInput').click();
$('pasteBtn').onclick = async () => {
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) {
      const type = it.types.find(t => t.startsWith('image/'));
      if (type) return processBlob(await it.getType(type));
    }
    setStatus('剪貼簿裡沒有圖片。先截圖，或用捷徑複製最新截圖再回來貼上。');
  } catch {
    setStatus('無法讀取剪貼簿，請改用「選截圖」。');
  }
};
$('demoBtn').onclick = async () => {
  const c = document.createElement('canvas'); c.width = 1170; c.height = 1500;
  const g = c.getContext('2d');
  g.fillStyle = '#f5f6f8'; g.fillRect(0, 0, 1170, 1500);
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(40, 180, 1090, 1100, 28); g.fill();
  g.fillStyle = '#1e1e1e'; g.font = 'bold 64px sans-serif'; g.fillText('預約詳情（假資料）', 60, 120);
  const rows = [['姓名','王小明'],['手機','0912345678'],['身分證','A123456789'],
    ['Email','wang@example.com'],['地址','新北市板橋區雙十路三段10巷1號'],
    ['預約項目','全身指壓 90 分鐘'],['金額','NT$ 1,300']];
  rows.forEach(([k, v], i) => {
    const y = 320 + i * 140;
    g.fillStyle = '#787878'; g.font = '46px sans-serif'; g.fillText(k, 100, y);
    g.fillStyle = '#1e1e1e'; g.fillText(v, 340, y);
  });
  c.toBlob(b => processBlob(b), 'image/png');
};

const saved = localStorage.getItem('customWords');
if (saved) $('customWords').value = saved;
$('customWords').addEventListener('change', e => localStorage.setItem('customWords', e.target.value));

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
window.addEventListener('resize', draw);
