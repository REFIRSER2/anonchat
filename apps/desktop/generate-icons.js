/**
 * Generate app icons and tray icons for Electron desktop app.
 *
 * Sources (from project root):
 *   - app_icon.png  → Window icon (icon.png, icon.ico, icon.icns.png)
 *   - tray_icon.png → System tray icon (tray.png, tray.ico)
 *
 * Run: node generate-icons.js
 */
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const ICONS_DIR = path.join(__dirname, 'icons');
const ROOT = path.join(__dirname, '..', '..');
const APP_ICON_SRC = path.join(ROOT, 'app_icon.png');
const TRAY_ICON_SRC = path.join(ROOT, 'tray_icon.png');

/**
 * Build a multi-size ICO file from an array of { size, data } PNG buffers.
 */
function buildIco(pngBuffers) {
  const numImages = pngBuffers.length;
  const headerSize = 6;
  const dirEntrySize = 16;

  let dataOffset = headerSize + dirEntrySize * numImages;
  const dirEntries = pngBuffers.map((img) => {
    const entry = {
      width: img.size === 256 ? 0 : img.size,
      height: img.size === 256 ? 0 : img.size,
      dataSize: img.data.length,
      dataOffset,
    };
    dataOffset += img.data.length;
    return entry;
  });

  const ico = Buffer.alloc(dataOffset);
  ico.writeUInt16LE(0, 0);
  ico.writeUInt16LE(1, 2);
  ico.writeUInt16LE(numImages, 4);

  let offset = headerSize;
  for (const entry of dirEntries) {
    ico.writeUInt8(entry.width, offset);
    ico.writeUInt8(entry.height, offset + 1);
    ico.writeUInt8(0, offset + 2);
    ico.writeUInt8(0, offset + 3);
    ico.writeUInt16LE(1, offset + 4);
    ico.writeUInt16LE(32, offset + 6);
    ico.writeUInt32LE(entry.dataSize, offset + 8);
    ico.writeUInt32LE(entry.dataOffset, offset + 12);
    offset += dirEntrySize;
  }

  pngBuffers.forEach((img, i) => {
    img.data.copy(ico, dirEntries[i].dataOffset);
  });

  return ico;
}

async function generateIcons() {
  if (!fs.existsSync(ICONS_DIR)) {
    fs.mkdirSync(ICONS_DIR, { recursive: true });
  }

  // ── App window icon (from app_icon.png) ─────────────────────────
  if (!fs.existsSync(APP_ICON_SRC)) {
    console.error(`app_icon.png not found: ${APP_ICON_SRC}`);
    process.exit(1);
  }

  const appBuf = fs.readFileSync(APP_ICON_SRC);
  const appMeta = await sharp(appBuf).metadata();
  console.log(`[app_icon] Source: ${appMeta.width}x${appMeta.height}`);

  // icon.png (512x512) — window icon + Linux
  await sharp(appBuf).resize(512, 512, { fit: 'cover', position: 'top' })
    .png().toFile(path.join(ICONS_DIR, 'icon.png'));
  console.log('Created icons/icon.png (512x512)');

  // icon.ico — multi-size ICO for Windows window icon
  const appIcoSizes = [16, 32, 48, 64, 128, 256];
  const appPngs = [];
  for (const s of appIcoSizes) {
    const data = await sharp(appBuf).resize(s, s, { fit: 'cover', position: 'top' }).png().toBuffer();
    appPngs.push({ size: s, data });
  }
  fs.writeFileSync(path.join(ICONS_DIR, 'icon.ico'), buildIco(appPngs));
  console.log(`Created icons/icon.ico (${appIcoSizes.join(',')}px)`);

  // icon.icns.png (1024x1024) — macOS base
  await sharp(appBuf).resize(1024, 1024, { fit: 'cover', position: 'top' })
    .png().toFile(path.join(ICONS_DIR, 'icon.icns.png'));
  console.log('Created icons/icon.icns.png (1024x1024)');

  // ── Tray icon (from tray_icon.png) ──────────────────────────────
  // The source has light-colored text on a transparent background,
  // which is invisible on most Windows taskbars.
  // We composite it onto a solid dark rounded-rect background.
  if (!fs.existsSync(TRAY_ICON_SRC)) {
    console.warn(`tray_icon.png not found: ${TRAY_ICON_SRC} — skipping tray icons`);
  } else {
    const trayBuf = fs.readFileSync(TRAY_ICON_SRC);
    const trayMeta = await sharp(trayBuf).metadata();
    console.log(`[tray_icon] Source: ${trayMeta.width}x${trayMeta.height}`);

    // Helper: create a tray icon at given size with dark background
    async function buildTrayPng(size) {
      const r = Math.round(size * 0.2); // corner radius (~20%)
      // Dark rounded-rect background SVG
      const bgSvg = Buffer.from(
        `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
          <rect x="0" y="0" width="${size}" height="${size}" rx="${r}" ry="${r}" fill="#1a1a2e"/>
        </svg>`
      );
      const bg = await sharp(bgSvg).png().toBuffer();
      // Resize source icon (with padding so text doesn't touch edges)
      const innerSize = Math.round(size * 0.8);
      const offset = Math.round((size - innerSize) / 2);
      const fg = await sharp(trayBuf)
        .resize(innerSize, innerSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png().toBuffer();
      // Composite foreground onto background
      return sharp(bg)
        .composite([{ input: fg, left: offset, top: offset }])
        .png().toBuffer();
    }

    // tray.png (32x32) — with dark background
    const tray32 = await buildTrayPng(32);
    fs.writeFileSync(path.join(ICONS_DIR, 'tray.png'), tray32);
    console.log('Created icons/tray.png (32x32, with background)');

    // tray.ico — 16 + 32px for Windows system tray
    const traySizes = [16, 32];
    const trayPngs = [];
    for (const s of traySizes) {
      const data = await buildTrayPng(s);
      trayPngs.push({ size: s, data });
    }
    fs.writeFileSync(path.join(ICONS_DIR, 'tray.ico'), buildIco(trayPngs));
    console.log(`Created icons/tray.ico (${traySizes.join(',')}px, with background)`);
  }

  console.log('\nDone! All icons generated in apps/desktop/icons/');
}

generateIcons().catch(console.error);
