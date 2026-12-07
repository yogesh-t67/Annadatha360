// AgriMart product images: studio-style renders of agri packs, drawn as SVG and exported to PNG for the app.
// Run from the repo root:  node design/agrimart/products.mjs
// Output: design/agrimart/svg/*.svg (source) and mobile/assets/mart/products/*.png (used by the app).
// These stand in for vendor photos until vendors upload their own; each vendor photo replaces its image.

import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const require = createRequire(path.join(root, 'web/package.json'));
const sharp = require('sharp');

const FONT = "Arial, Helvetica, sans-serif";

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + (amount >= 0 ? (255 - v) * amount : v * amount))));
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('');
}

/** Soft studio backdrop with a floor glow and a contact shadow under the product. */
function stage(id, tint, shadowW = 250) {
  return `
  <defs>
    <radialGradient id="${id}-bg" cx="50%" cy="38%" r="75%">
      <stop offset="0" stop-color="${shade(tint, 0.86)}"/>
      <stop offset="0.6" stop-color="${shade(tint, 0.7)}"/>
      <stop offset="1" stop-color="${shade(tint, 0.45)}"/>
    </radialGradient>
    <radialGradient id="${id}-floor" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.75"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${id}-shadow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${shade(tint, -0.75)}" stop-opacity="0.45"/>
      <stop offset="1" stop-color="${shade(tint, -0.75)}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${id}-sheen" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity="0.28"/>
      <stop offset="0.18" stop-color="#fff" stop-opacity="0.05"/>
      <stop offset="0.34" stop-color="#fff" stop-opacity="0.38"/>
      <stop offset="0.5" stop-color="#fff" stop-opacity="0.04"/>
      <stop offset="0.85" stop-color="#000" stop-opacity="0.12"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.32"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#${id}-bg)"/>
  <ellipse cx="400" cy="640" rx="330" ry="90" fill="url(#${id}-floor)"/>
  <ellipse cx="400" cy="668" rx="${shadowW}" ry="26" fill="url(#${id}-shadow)"/>`;
}

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800">${body}</svg>`;

/** A filled sack (seed / fertilizer / compost) with a printed front panel. */
function sack({ id, tint, body, band, ink, brand, title, sub, weight, badge, footer = '', brandInk = '#fff', woven = false, kraft = false }) {
  const dark = shade(body, -0.35);
  const outline = 'M215 170 Q400 128 585 170 L612 640 Q400 690 188 640 Z';
  const weave = woven
    ? Array.from({ length: 26 }, (_, i) => `<line x1="200" y1="${190 + i * 18}" x2="600" y2="${190 + i * 18}" stroke="#fff" stroke-opacity="0.08" stroke-width="2"/>`).join('') +
      Array.from({ length: 22 }, (_, i) => `<line x1="${215 + i * 18}" y1="170" x2="${205 + i * 18}" y2="650" stroke="#000" stroke-opacity="0.05" stroke-width="2"/>`).join('')
    : '';
  const fibres = kraft
    ? Array.from({ length: 60 }, (_, i) => `<circle cx="${220 + ((i * 97) % 370)}" cy="${190 + ((i * 53) % 440)}" r="${1 + (i % 3)}" fill="#3b2412" opacity="0.12"/>`).join('')
    : '';
  return svg(`${stage(id, tint)}
  <defs><clipPath id="${id}-clip"><path d="${outline}"/></clipPath></defs>
  <path d="${outline}" fill="${body}"/>
  <g clip-path="url(#${id}-clip)">
    ${weave}${fibres}
    <rect x="180" y="120" width="440" height="80" fill="${dark}" opacity="0.55"/>
    <path d="M180 196 Q400 172 620 196" stroke="#fff" stroke-opacity="0.35" stroke-width="3" fill="none" stroke-dasharray="10 8"/>
    <rect x="180" y="560" width="440" height="120" fill="${band}"/>
    <rect x="180" y="${300}" width="440" height="12" fill="${band}" opacity="0.9"/>
    <rect x="180" y="0" width="440" height="800" fill="url(#${id}-sheen)"/>
  </g>
  <rect x="240" y="330" width="320" height="200" rx="18" fill="#fff" opacity="0.97"/>
  <text x="400" y="262" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="34" letter-spacing="3" fill="${brandInk}">${brand.toUpperCase()}</text>
  <text x="400" y="392" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="${title.length > 9 ? 40 : 52}" fill="${ink}">${title}</text>
  <text x="400" y="436" text-anchor="middle" font-family="${FONT}" font-weight="600" font-size="22" fill="${shade(ink, 0.25)}">${sub}</text>
  <rect x="330" y="462" width="140" height="44" rx="22" fill="${ink}"/>
  <text x="400" y="492" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="24" fill="#fff">${weight}</text>
  ${badge ?? ''}
  ${footer ? `<text x="400" y="628" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="22" letter-spacing="2" fill="#fff" opacity="0.95">${footer}</text>` : ''}`);
}

/** A plastic bottle (pesticide / bio-input) with a cap, a wrap label and, for chemicals, the warning diamond. */
function bottle({ id, tint, body, cap, ink, brand, title, sub, volume, diamond, amber = false }) {
  const outline = 'M330 250 Q330 214 360 206 L360 168 L440 168 L440 206 Q470 214 470 250 L520 300 Q545 326 545 370 L545 600 Q545 640 505 640 L295 640 Q255 640 255 600 L255 370 Q255 326 280 300 Z';
  return svg(`${stage(id, tint, 200)}
  <defs>
    <clipPath id="${id}-clip"><path d="${outline}"/></clipPath>
    <linearGradient id="${id}-cap" x1="0" x2="1"><stop offset="0" stop-color="${shade(cap, -0.4)}"/><stop offset="0.4" stop-color="${shade(cap, 0.35)}"/><stop offset="1" stop-color="${shade(cap, -0.45)}"/></linearGradient>
  </defs>
  <path d="${outline}" fill="${body}" opacity="${amber ? 0.92 : 1}"/>
  <g clip-path="url(#${id}-clip)">
    <rect x="240" y="350" width="320" height="250" fill="#fff"/>
    <rect x="240" y="350" width="320" height="54" fill="${ink}"/>
    <rect x="240" y="574" width="320" height="26" fill="${ink}"/>
    <rect x="240" y="150" width="320" height="520" fill="url(#${id}-sheen)"/>
  </g>
  <rect x="348" y="120" width="104" height="70" rx="12" fill="url(#${id}-cap)"/>
  ${Array.from({ length: 7 }, (_, i) => `<rect x="${356 + i * 13}" y="126" width="5" height="58" rx="2" fill="#000" opacity="0.15"/>`).join('')}
  <text x="400" y="387" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="26" letter-spacing="3" fill="#fff">${brand.toUpperCase()}</text>
  <text x="400" y="456" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="${title.length > 10 ? 30 : 38}" fill="${ink}">${title}</text>
  <text x="400" y="492" text-anchor="middle" font-family="${FONT}" font-weight="600" font-size="20" fill="${shade(ink, 0.3)}">${sub}</text>
  <text x="${diamond ? 360 : 400}" y="546" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="26" fill="${ink}">${volume}</text>
  ${diamond ? `<g transform="translate(476 538) rotate(45)"><rect x="-26" y="-26" width="40" height="40" fill="#fff" stroke="#111" stroke-width="3" transform="translate(6 6)"/><path d="M-20 6 L6 -20 L32 6 Z" transform="rotate(-45)" fill="${diamond}"/></g>` : ''}`);
}

function seedsProp(color, n = 18, y = 660) {
  return Array.from({ length: n }, (_, i) => {
    const x = 150 + ((i * 73) % 500);
    const yy = y + ((i * 37) % 60) - 10;
    return `<ellipse cx="${x}" cy="${yy}" rx="11" ry="5" transform="rotate(${(i * 47) % 180} ${x} ${yy})" fill="${color}" opacity="0.95"/>`;
  }).join('');
}

function leaf(x, y, s, r, c) {
  return `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M0 0 C30 -40 90 -40 120 0 C90 40 30 40 0 0 Z" fill="${c}"/><path d="M0 0 L118 0" stroke="${shade(c, -0.35)}" stroke-width="3"/></g>`;
}

const products = [
  {
    file: 'paddy-seed',
    make: () =>
      sack({ id: 'a', tint: '#2f8a4a', body: '#1f7a3f', band: '#e8b923', ink: '#145c2f', brand: 'Sri Lakshmi', title: 'BPT 5204', sub: 'Samba Mahsuri paddy', weight: '10 kg', footer: 'CERTIFIED SEED',
        badge: `<circle cx="548" cy="560" r="44" fill="#e8b923" stroke="#fff" stroke-width="4"/><text x="548" y="556" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="16" fill="#145c2f">85%</text><text x="548" y="576" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="11" fill="#145c2f">GERMINATION</text>` })
        .replace('</svg>', `${seedsProp('#d8b45a')}</svg>`),
  },
  {
    file: 'dap-fertilizer',
    make: () =>
      sack({ id: 'b', tint: '#2a62b8', body: '#f4f6fb', band: '#2a62b8', ink: '#1d4c96', brandInk: '#1d4c96', brand: 'Fertiliser', title: 'DAP', sub: 'NPK 18 : 46 : 0', weight: '50 kg', footer: 'DI-AMMONIUM PHOSPHATE', woven: true })
        .replace('</svg>', `${Array.from({ length: 26 }, (_, i) => `<circle cx="${160 + ((i * 61) % 480)}" cy="${652 + ((i * 29) % 50)}" r="${6 + (i % 3)}" fill="#9fa8b6"/>`).join('')}</svg>`),
  },
  {
    file: 'urea',
    make: () =>
      sack({ id: 'u', tint: '#2e7d32', body: '#f6f8f4', band: '#2e7d32', ink: '#1b5e20', brandInk: '#1b5e20', brand: 'Fertiliser', title: 'UREA', sub: 'Neem coated · 46% N', weight: '45 kg', footer: 'NEEM COATED UREA', woven: true,
        badge: `<g transform="translate(548 560)">${leaf(-40, 0, 0.5, -30, '#66bb6a').replace(/^<g transform="translate\(-40 0\)/, '<g transform="translate(-40 0)')}</g>` })
        .replace('</svg>', `${Array.from({ length: 30 }, (_, i) => `<circle cx="${150 + ((i * 59) % 500)}" cy="${650 + ((i * 31) % 52)}" r="${5 + (i % 3)}" fill="#ffffff" stroke="#c8d3c4" stroke-width="2"/>`).join('')}${leaf(120, 690, 0.7, -20, '#4caf50')}${leaf(610, 700, 0.6, -165, '#388e3c')}</svg>`),
  },
  {
    file: 'insecticide',
    make: () => bottle({ id: 'c', tint: '#c0482b', body: '#e6e2dc', cap: '#c0392b', ink: '#7d1f12', brand: 'Krishi Guard', title: 'Imidacloprid', sub: '17.8% SL', volume: '250 ml', diamond: '#e3a008' }),
  },
  {
    file: 'neem-oil',
    make: () =>
      bottle({ id: 'd', tint: '#3d8f4f', body: '#a86b12', cap: '#2e7d32', ink: '#1f5f2c', brand: 'Green Agro', title: 'Neem Oil', sub: 'Azadirachtin 1500 ppm', volume: '1 litre', amber: true })
        .replace('</svg>', `${leaf(150, 640, 1.1, -25, '#4caf50')}${leaf(560, 650, 1, -160, '#388e3c')}${leaf(520, 610, 0.8, -140, '#66bb6a')}</svg>`),
  },
  {
    file: 'battery-sprayer',
    make: () =>
      svg(`${stage('e', '#d9a400', 220)}
  <defs><linearGradient id="e-body" x1="0" x2="1"><stop offset="0" stop-color="#b58600"/><stop offset="0.35" stop-color="#ffd54f"/><stop offset="0.7" stop-color="#f2b705"/><stop offset="1" stop-color="#a07400"/></linearGradient></defs>
  <rect x="250" y="190" width="260" height="440" rx="60" fill="url(#e-body)"/>
  <rect x="330" y="150" width="100" height="56" rx="14" fill="#1b1b1b"/>
  <rect x="262" y="250" width="20" height="330" rx="10" fill="#1b1b1b" opacity="0.85"/>
  <rect x="478" y="250" width="20" height="330" rx="10" fill="#1b1b1b" opacity="0.85"/>
  <rect x="292" y="300" width="176" height="190" rx="18" fill="#fff"/>
  <text x="380" y="346" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="25" fill="#14532d">KNAPSACK</text>
  <text x="380" y="394" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="40" fill="#1b1b1b">16 L</text>
  <text x="380" y="430" text-anchor="middle" font-family="${FONT}" font-weight="600" font-size="18" fill="#444">Battery sprayer</text>
  <rect x="320" y="448" width="120" height="28" rx="14" fill="#14532d"/><text x="380" y="468" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="16" fill="#fff">12V · 8Ah</text>
  <path d="M510 520 Q600 520 610 430 L640 250" stroke="#1b1b1b" stroke-width="12" fill="none" stroke-linecap="round"/>
  <rect x="628" y="214" width="26" height="60" rx="8" fill="#14532d" transform="rotate(10 641 244)"/>
  <rect x="250" y="190" width="260" height="440" rx="60" fill="url(#e-sheen)" opacity="0.6"/>`),
  },
  {
    file: 'drip-pipe',
    make: () =>
      svg(`${stage('f', '#1d7fd6', 260)}
  ${Array.from({ length: 9 }, (_, i) => `<ellipse cx="400" cy="420" rx="${250 - i * 22}" ry="${190 - i * 17}" fill="none" stroke="${i % 2 ? '#20262b' : '#2f383f'}" stroke-width="22"/>`).join('')}
  <ellipse cx="400" cy="420" rx="52" ry="40" fill="#cfe3f5"/>
  ${[0, 60, 130, 210, 290].map((a) => `<circle cx="${400 + 228 * Math.cos((a * Math.PI) / 180)}" cy="${420 + 172 * Math.sin((a * Math.PI) / 180)}" r="10" fill="#1d7fd6"/>`).join('')}
  <rect x="270" y="610" width="260" height="70" rx="16" fill="#fff"/>
  <text x="400" y="640" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="24" fill="#1d4c96">DRIP KIT · 1 ACRE</text>
  <text x="400" y="668" text-anchor="middle" font-family="${FONT}" font-weight="600" font-size="18" fill="#444">Pipes, drippers and filter</text>`),
  },
  {
    file: 'cotton-seed',
    make: () =>
      svg(`${stage('g', '#7b4aa0', 180)}
  <defs><linearGradient id="g-body" x1="0" x2="1"><stop offset="0" stop-color="#4b2a66"/><stop offset="0.35" stop-color="#9b6cc4"/><stop offset="0.7" stop-color="#7b4aa0"/><stop offset="1" stop-color="#3f2257"/></linearGradient></defs>
  <path d="M265 170 L535 170 L560 640 Q400 664 240 640 Z" fill="url(#g-body)"/>
  <rect x="265" y="170" width="270" height="34" fill="#3f2257"/>
  <path d="M272 214 L528 214" stroke="#fff" stroke-opacity="0.5" stroke-width="3" stroke-dasharray="8 6"/>
  <rect x="292" y="300" width="216" height="240" rx="18" fill="#fff"/>
  <text x="400" y="262" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="30" letter-spacing="3" fill="#f0c75e">SRI LAKSHMI</text>
  <text x="400" y="352" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="34" fill="#4b2a66">Bt Cotton</text>
  <text x="400" y="386" text-anchor="middle" font-family="${FONT}" font-weight="600" font-size="19" fill="#6d4a8a">Hybrid seed · Kharif</text>
  <circle cx="400" cy="450" r="38" fill="#f5f5f5" stroke="#d6cbe2" stroke-width="3"/>
  <circle cx="384" cy="440" r="16" fill="#fff"/><circle cx="414" cy="440" r="16" fill="#fff"/><circle cx="400" cy="462" r="18" fill="#fff"/>
  <rect x="340" y="500" width="120" height="30" rx="15" fill="#4b2a66"/><text x="400" y="521" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="18" fill="#fff">450 g</text>
  <path d="M265 170 L535 170 L560 640 Q400 664 240 640 Z" fill="url(#g-sheen)" opacity="0.7"/>`),
  },
  {
    file: 'vermicompost',
    make: () =>
      sack({ id: 'h', tint: '#7a5230', body: '#b98a55', band: '#5b8c2a', ink: '#5a3b1c', brand: 'Green Agro', title: 'Vermi', sub: 'compost · 100% organic', weight: '5 kg', kraft: true,
        badge: `<circle cx="548" cy="560" r="46" fill="#5b8c2a" stroke="#fff" stroke-width="4"/><text x="548" y="566" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="16" fill="#fff">ORGANIC</text>` })
        .replace('</svg>', `<ellipse cx="400" cy="690" rx="230" ry="20" fill="#4a2f17"/>${leaf(120, 700, 0.8, -20, '#6aa84f')}</svg>`),
  },
  {
    file: 'drone-spraying',
    make: () =>
      svg(`<defs>
    <linearGradient id="k-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe8fb"/><stop offset="1" stop-color="#eef7ff"/></linearGradient>
    <linearGradient id="k-field" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cb342"/><stop offset="1" stop-color="#33691e"/></linearGradient>
    <linearGradient id="k-mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3f2fd" stop-opacity="0.9"/><stop offset="1" stop-color="#e3f2fd" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#k-sky)"/>
  <circle cx="660" cy="140" r="56" fill="#ffe082"/>
  <path d="M0 560 Q400 500 800 560 L800 800 L0 800 Z" fill="url(#k-field)"/>
  ${Array.from({ length: 11 }, (_, i) => `<path d="M${400 + (i - 5) * 20} 545 L${400 + (i - 5) * 150} 800" stroke="#2e5d16" stroke-opacity="0.45" stroke-width="6"/>`).join('')}
  <path d="M300 380 L250 600 L550 600 L500 380 Z" fill="url(#k-mist)"/>
  ${Array.from({ length: 24 }, (_, i) => `<circle cx="${270 + ((i * 41) % 260)}" cy="${420 + ((i * 23) % 160)}" r="${3 + (i % 3)}" fill="#bbdefb"/>`).join('')}
  <g>
    <line x1="400" y1="330" x2="190" y2="250" stroke="#263238" stroke-width="16" stroke-linecap="round"/>
    <line x1="400" y1="330" x2="610" y2="250" stroke="#263238" stroke-width="16" stroke-linecap="round"/>
    <line x1="400" y1="330" x2="240" y2="380" stroke="#263238" stroke-width="16" stroke-linecap="round"/>
    <line x1="400" y1="330" x2="560" y2="380" stroke="#263238" stroke-width="16" stroke-linecap="round"/>
    ${[[190, 250], [610, 250], [240, 380], [560, 380]].map(([x, y]) => `<rect x="${x - 12}" y="${y - 30}" width="24" height="30" rx="6" fill="#37474f"/><ellipse cx="${x}" cy="${y - 34}" rx="92" ry="12" fill="#90a4ae" opacity="0.55"/><ellipse cx="${x}" cy="${y - 34}" rx="14" ry="6" fill="#263238"/>`).join('')}
    <rect x="330" y="290" width="140" height="80" rx="24" fill="#f5f5f5" stroke="#cfd8dc" stroke-width="4"/>
    <rect x="342" y="300" width="116" height="26" rx="13" fill="#1f7a3f"/>
    <text x="400" y="319" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="14" fill="#fff">AGRI DRONE</text>
    <rect x="365" y="368" width="70" height="44" rx="10" fill="#e8b923"/>
    <rect x="340" y="410" width="120" height="10" rx="5" fill="#263238"/>
    <circle cx="350" cy="424" r="7" fill="#263238"/><circle cx="450" cy="424" r="7" fill="#263238"/>
  </g>
  <rect x="230" y="660" width="340" height="82" rx="18" fill="#fff" opacity="0.96"/>
  <text x="400" y="696" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="28" fill="#145c2f">Drone spraying</text>
  <text x="400" y="728" text-anchor="middle" font-family="${FONT}" font-weight="600" font-size="20" fill="#444">1 acre in about 10 minutes</text>`),
  },
];

const svgDir = path.join(here, 'svg');
const pngDir = path.join(root, 'mobile/assets/mart/products');
mkdirSync(svgDir, { recursive: true });
mkdirSync(pngDir, { recursive: true });
const seedDir = path.join(root, 'backend/app/jobs/seed_images');
mkdirSync(seedDir, { recursive: true });
for (const p of products) {
  const out = p.make();
  writeFileSync(path.join(svgDir, `${p.file}.svg`), out);
  const png = await sharp(Buffer.from(out)).resize(720, 720).png({ compressionLevel: 9, palette: true, quality: 90 }).toBuffer();
  writeFileSync(path.join(pngDir, `${p.file}.png`), png);
  writeFileSync(path.join(seedDir, `${p.file}.png`), png); // the test-data seeder uploads these as vendor photos
  console.log('made', p.file);
}
