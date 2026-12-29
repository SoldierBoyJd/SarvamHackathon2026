// After editing a path, run npm run bake:sculptures with CHROMIUM_PATH set.
// Sample in the same SVG engine used by the original live renderer.
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';

const TAU = 2 * Math.PI;
const sculptures = {
  home: { name: 'heart', hue: 0 },
  conversations: {
    name: 'speech bubble', hue: -4,
    path: 'M56 27 H142 Q188 27 188 73 V108 Q188 147 148 147 H98 L51 179 L57 147 Q12 145 12 105 V70 Q12 27 56 27 Z ' +
      'M56 87 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M96 87 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M136 87 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0',
  },
  calls: {
    name: 'ringing phone', hue: 4,
    path: 'M42 18 Q49 11 57 22 L78 56 Q82 63 76 70 L61 86 Q80 121 114 139 L130 124 Q137 118 144 122 L178 143 Q189 150 182 158 L165 177 Q154 190 134 183 Q48 152 17 66 Q10 46 23 35 Z ' +
      'M110 53 Q141 59 147 90 M114 17 Q174 26 183 86',
  },
  memories: {
    name: 'open book', hue: 2,
    path: 'M100 53 Q64 22 12 37 L12 153 Q58 138 100 169 Q142 138 188 153 L188 37 Q136 22 100 53 L100 169 ' +
      'M37 74 Q59 69 76 81 M37 105 Q59 100 76 112 M124 81 Q141 69 163 74 M124 112 Q141 100 163 105',
  },
  activities: {
    name: 'game controller', hue: -2,
    path: 'M65 42 H135 Q165 42 173 74 L190 136 C196 165 168 174 151 156 L126 130 H74 L49 156 C32 174 4 165 10 136 L27 74 Q35 42 65 42 Z ' +
      'M45 89 H81 M63 71 V107 M127 95 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M149 76 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0',
  },
  together: {
    name: 'heart calendar', hue: 5,
    path: 'M38 36 H162 Q179 36 179 54 V159 Q179 178 160 178 H40 Q21 178 21 159 V54 Q21 36 38 36 Z ' +
      'M58 18 V49 M142 18 V49 M22 73 H178 M100 152 L71 126 C51 105 84 85 100 107 C116 85 149 105 129 126 Z',
  },
  family: {
    name: 'family portrait', hue: 7,
    path: 'M100 30 a26 26 0 1 0 0 52 a26 26 0 1 0 0 -52 M54 166 V147 C54 94 146 94 146 147 V166 Z ' +
      'M38 54 a18 18 0 1 0 0 36 a18 18 0 1 0 0 -36 M49 111 Q10 105 10 144 V150 H30 ' +
      'M162 54 a18 18 0 1 0 0 36 a18 18 0 1 0 0 -36 M151 111 Q190 105 190 144 V150 H170',
  },
  'ai-companion': {
    name: 'constellation', hue: -6,
    path: 'M85 14 C96 81 109 94 167 104 C109 114 96 127 85 188 C74 127 61 114 7 104 C61 94 74 81 85 14 Z ' +
      'M161 12 Q165 41 191 44 Q165 47 161 76 Q157 47 131 44 Q157 41 161 12 Z',
  },
  settings: {
    name: 'gear', hue: -8,
    path: Array.from({ length: 8 }, (_, i) =>
      [-.32, -.20, -.15, .15, .20, .32].map((offset, j) => {
        const a = i * TAU / 8 + offset;
        const r = j === 2 || j === 3 ? 92 : 69;
        return (i + j ? 'L' : 'M') + (100 + r * Math.cos(a)) + ' ' + (100 + r * Math.sin(a));
      }).join(' ')).join(' ') + ' Z M100 67 a33 33 0 1 0 0 66 a33 33 0 1 0 0 -66',
  },
};

const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH});
try {
  const page = await browser.newPage();
  const baked = await page.evaluate(definitions => {
    const path = document.createElementNS('http://www.w3.org/2000/svg','path');
    for (const item of Object.values(definitions)) {
      if (!item.path) continue;
      path.setAttribute('d',item.path);
      const length = path.getTotalLength();
      // Unsigned little-endian x,y pairs in hundredths of one SVG unit.
      const points = new DataView(new ArrayBuffer(560 * 4));
      for (let i=0;i<560;i++) {
        const point = path.getPointAtLength((i+.5)*length/560);
        points.setUint16(i*4, Math.round(point.x*100), true);
        points.setUint16(i*4+2, Math.round(point.y*100), true);
      }
      item.points = btoa(String.fromCharCode(...new Uint8Array(points.buffer)));
      delete item.path;
    }
    return definitions;
  }, sculptures);
  await writeFile(new URL('../src/components/scene/sculpturePoints.json', import.meta.url),
    JSON.stringify(baked,null,2)+'\n');
} finally { await browser.close(); }
