# 個資遮罩 PWA（MVP）

截圖個資在本機遮罩：姓名只露第一字、手機遮後 6 碼（0912******）、
身分證/Email/車牌/統編/LINE ID 只露第一碼、地址/生日/銀行帳號全遮。

- 辨識：PaddleOCR PP-OCRv5 mobile（瀏覽器 WASM，本機執行，圖片不上傳）
- 離線：Service Worker 快取程式、ORT wasm 與模型；首次連網下載約 45MB，之後離線可用
- 預覽可點框取消/恢復、拖曳補框；自訂敏感詞只存 localStorage

## 開發
npm install && ./build.sh   # 產出 dist/
node test.mjs               # headless 測試（含離線重載）

## 部署
把 dist/ 整包丟到任何靜態主機（Cloudflare Pages / GitHub Pages），需 HTTPS。
手機 Safari 開啟後「加入主畫面」，先按「用假圖試試」讓模型下載快取完成，即可離線使用。
