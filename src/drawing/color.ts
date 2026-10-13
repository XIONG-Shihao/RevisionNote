export function hsvToHex(hue: number, saturation: number, value: number) {
  const c = value * saturation, h = hue / 60, x = c * (1 - Math.abs(h % 2 - 1)), m = value - c;
  const [r, g, b] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  return `#${[r, g, b].map(n => Math.round((n + m) * 255).toString(16).padStart(2, '0')).join('')}`;
}

export function hexToHsv(color: string) {
  const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);
  const [r, g, b] = rgb, max = Math.max(...rgb), min = Math.min(...rgb), d = max - min;
  let hue = !d ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hue = (hue * 60 + 360) % 360;
  return { h: hue, s: max ? d / max : 0, v: max };
}

export const colorStrip = ['#ff3030', '#ff9300', '#ffff00', '#00e600', '#00e6e6', '#003dff', '#ee20ed', '#8b238f', '#a6804b', '#ffffff', '#929292', '#000000'];
const gridHues = [192, 220, 258, 286, 328, 0, 23, 35, 50, 66, 82, 102];
export const colorGrid = [
  ...Array.from({ length: 12 }, (_, i) => hsvToHex(0, 0, 1 - i / 11)),
  ...Array.from({ length: 9 }, (_, row) => gridHues.map(hue => hsvToHex(hue, row < 5 ? 1 : 1 - (row - 4) / 5, row < 5 ? .23 + row * .18 : .96))).flat(),
];
