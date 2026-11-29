// Tải 12 ảnh chọn gu (bước 3 onboarding) từ Unsplash về public/onboarding/gu/.
// Giữ nguyên tỷ lệ rộng-cao của ảnh gốc (chỉ thu nhỏ bề rộng, không cắt).
// Chạy: node scripts/fetch-onboarding-photos.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'onboarding', 'gu');
const WIDTH = 900; // ô ảnh rộng ~165–250px CSS; 900px đủ nét cho màn hình 3x

// id trong PC_GRID (src/screens/Onboarding.jsx) → id ảnh Unsplash
const PHOTOS = {
  g1:  '1793345243441-603e9475e0ef', // Truyền thống
  g2:  '1625212573845-8a269d2e70a2', // Hàn
  g3:  '1739588633133-6911c2455445', // Sang trọng
  g4:  '1767257718911-9cda5a29372d', // Mộc mạc
  g5:  '1558599308-acc9feb34773',    // Tự nhiên
  g6:  '1551198643-b2a9ed2e3236',    // Hiện đại tối giản
  g7:  '1793345242950-3976d490b406', // Truyền thống
  g8:  '1791276091377-58c2553d5b5f', // Hàn
  g9:  '1790845740942-1dcbf62514be', // Sang trọng
  g10: '1634963515771-aac74aaf703c', // Mộc mạc
  g11: '1532107240529-37e00566655d', // Tự nhiên
  g12: '1776929524861-53cd1ba376b2', // Hiện đại tối giản
};

await mkdir(OUT, { recursive: true });
let failed = 0;
for (const [name, id] of Object.entries(PHOTOS)) {
  const url = `https://images.unsplash.com/photo-${id}?w=${WIDTH}&fm=jpg&q=78`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 5000 || buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('không phải file JPEG hợp lệ');
    await writeFile(join(OUT, `${name}.jpg`), buf);
    console.log(`ok   ${name}.jpg  ${(buf.length / 1024).toFixed(0)} KB`);
  } catch (e) {
    failed++;
    console.error(`LỖI  ${name}.jpg  ${e.message}`);
  }
}
if (failed) { console.error(`\n${failed} ảnh tải lỗi.`); process.exit(1); }
console.log('\nXong: 12 ảnh trong public/onboarding/gu/');
