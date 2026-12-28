// Redraws every icon from the shape in mark.json. Usage: CHROME=/path/to/chrome node build/icons.js (needs playwright-core)
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const path = require("node:path");
const mark = require("./mark.json");
const root = path.join(__dirname, "..");
// size of the mark and corner radius are shares of the shorter side; small icons get a larger mark without gaps at the crossings
const icon = (w, h, { inset = 0, radius = 0, share } = {}) => {
  const s = Math.min(w, h);
  const k = ((s - 2 * inset * s) * (share || (s <= 20 ? 0.86 : s <= 32 ? 0.8 : s <= 64 ? 0.76 : 0.68))) / 32;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect x="${inset * s}" y="${inset * s}" width="${w - 2 * inset * s}" height="${h - 2 * inset * s}" rx="${radius * s}" fill="#f6c915"/><g transform="translate(${(w - 32 * k) / 2} ${(h - 32 * k) / 2}) scale(${k})"><path fill="#191814" fill-rule="evenodd" d="${s <= 32 ? mark.small : mark.path}"/></g></svg>`;
};
const files = {
  "build/icon.png": [1024, 1024, { radius: 0.09 }],
  "build/icon-mac.png": [1024, 1024, { inset: 0.098, radius: 0.18 }],
  "build/appx/StoreLogo.png": [50, 50],
  "build/appx/Square44x44Logo.png": [44, 44],
  "build/appx/Square44x44Logo.targetsize-44_altform-unplated.png": [44, 44, { radius: 0.09 }],
  "build/appx/Square44x44Logo.targetsize-256_altform-unplated.png": [256, 256, { radius: 0.09 }],
  "build/appx/Square44x44Logo.targetsize-32_altform-unplated.png": [32, 32, { radius: 0.09 }],
  "build/appx/Square44x44Logo.targetsize-24_altform-unplated.png": [24, 24, { radius: 0.09 }],
  "build/appx/Square150x150Logo.png": [150, 150, { share: 0.52 }],
  "build/appx/Square150x150Logo.scale-200.png": [300, 300, { share: 0.52 }],
  "build/appx/Wide310x150Logo.png": [310, 150, { share: 0.52 }],
  "build/appx/Wide310x150Logo.scale-200.png": [620, 300, { share: 0.52 }],
  "extension/icons/16.png": [16, 16, { radius: 0.09 }],
  "extension/icons/48.png": [48, 48, { radius: 0.09 }],
  "extension/icons/128.png": [128, 128, { radius: 0.09 }],
};
// An .ico file is a small directory followed by one PNG for each size
const ico = (images) => {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(([size, png], i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size % 256, at);
    head.writeUInt8(size % 256, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map(([, png]) => png)]);
};
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--no-sandbox"] });
  const page = await browser.newPage();
  const draw = async (w, h, options) => {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<body style="margin:0;overflow:hidden">${icon(w, h, options)}`);
    return page.screenshot({ omitBackground: true });
  };
  for (const [name, options] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), await draw(...options));
  }
  const windows = [];
  for (const size of [16, 20, 24, 32, 40, 48, 64, 128, 256]) windows.push([size, await draw(size, size, { radius: 0.09 })]);
  fs.writeFileSync(path.join(__dirname, "icon.ico"), ico(windows));
  fs.writeFileSync(path.join(root, "app", "icon.svg"), icon(64, 64, { radius: 0.09 }));
  // The extension cannot read files from build/, so its button carries a copy of the shape
  const script = path.join(root, "extension", "content.js");
  fs.writeFileSync(script, fs.readFileSync(script, "utf8").replace(/(path\.setAttribute\("d", ")[^"]*/, `$1${mark.small}`));
  await browser.close();
})();
