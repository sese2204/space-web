// A 1080 x 1350 keepsake over a picture made for this birthday.
// Drawn locally; nothing leaves the device.
export const CARD = [1080, 1350];
export const HOME = 'sese2204.github.io/space-web';
const [W, H] = CARD;
const LEFT = 72,
  WIDE = W - LEFT * 2;

/** Exoscape-1995-03-12-그날의-달.png */
export const cardFile = (ms, card) =>
  ['Exoscape', new Date(ms + 9 * 3600000).toISOString().slice(0, 10), card.name.replaceAll(' ', '-')].join('-') + '.png';

/** The richest share this browser takes. The words and address never name the date. */
export function shareData(file, url, canShare) {
  const text = '내가 태어난 날의 우주에서 뽑은 카드야. 너도 한 장 뽑아 봐.';
  return [{ files: [file], text, url }, { files: [file], text: text + ' ' + url }, { files: [file] }].find(canShare) ?? null;
}

export async function drawCard(view, card) {
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = CARD;
  const ctx = canvas.getContext('2d');
  const font = (size, weight = 500) => (ctx.font = weight + ' ' + size + 'px "Space Grotesk", system-ui, sans-serif');
  // Long names shrink instead of running off the card.
  function text(value, x, y, color, size, weight, room = WIDE) {
    font(size, weight);
    const wide = ctx.measureText(value).width;
    if (wide > room) font(Math.floor((size * room) / wide), weight);
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
    return Math.min(wide, room);
  }
  ctx.drawImage(view, 0, 0, W, H);
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  for (const [at, alpha] of [[0, 'd0'], [0.07, '80'], [0.16, '00'], [0.5, '00'], [0.63, 'c8'], [0.72, 'f4'], [0.8, 'ff']]) shade.addColorStop(at, '#02040a' + alpha);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  ctx.shadowColor = '#02040a';
  ctx.shadowBlur = 14;
  text('EXOSCAPE', LEFT, 100, '#fff', 34, 600);
  ctx.textAlign = 'right';
  text(card.name, W - LEFT, 100, '#fff', 38, 600);
  ctx.textAlign = 'left';

  const base = card.sub ? -20 : 30;
  const dated = text(card.date, LEFT, 812 + base, '#ffd9a0', 42, 600);
  if (card.rare) {
    font(36, 600);
    const wide = ctx.measureText(card.rare).width,
      x = LEFT + dated + 26;
    ctx.strokeStyle = '#ffd9a0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, 772 + base, wide + 40, 56, 28);
    ctx.stroke();
    text(card.rare, x + 20, 812 + base, '#ffd9a0', 36, 600);
  }
  text(card.title, LEFT - 4, 930 + base, '#fff', 112, 600);
  if (card.sub) text(card.sub, LEFT, 987, '#fff', card.quiet ? 38 : 52, 600);
  text(card.line, LEFT, 1052, '#d5e4fa', 40);

  ctx.fillStyle = '#ffffff30';
  ctx.fillRect(LEFT, 1088, WIDE, 1);
  const step = WIDE / Math.max(3, card.facts.length);
  card.facts.forEach(([key, value], i) => {
    text(key, LEFT + i * step, 1146, '#a9bedb', 36, 500, step - 18);
    text(value, LEFT + i * step, 1204, '#fff', 48, 600, step - 18);
  });
  text(HOME, LEFT, 1296, '#a9bedb', 34, 500);
  ctx.textAlign = 'right';
  text('값은 계산, 구도는 연출', W - LEFT, 1296, '#8aa0bf', 32, 500);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(Error('card image was not made'))), 'image/png'));
}
