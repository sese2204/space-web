// A 1080 x 1350 keepsake over a picture made for this birthday.
// Drawn locally; nothing leaves the device.
export const CARD = [1080, 1350];
const [W, H] = CARD;

export async function drawCard({ view, star, moon, life, date }) {
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const font = (size, weight = 500) => (ctx.font = weight + ' ' + size + 'px "Space Grotesk", system-ui, sans-serif');
  const text = (value, x, y, color) => {
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  };
  ctx.drawImage(view, 0, 0, W, H);
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, '#02040ae0');
  shade.addColorStop(0.07, '#02040a90');
  shade.addColorStop(0.17, '#02040a00');
  shade.addColorStop(0.5, '#02040a00');
  shade.addColorStop(0.68, '#02040ad8');
  shade.addColorStop(0.79, '#02040a');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  const left = 76;
  ctx.shadowColor = '#02040a';
  ctx.shadowBlur = 14;
  font(25, 600);
  text('EXOSCAPE', left, 92, '#fff');
  ctx.textAlign = 'right';
  font(25);
  text('내가 태어난 날의 우주', W - left, 92, '#fff');
  ctx.textAlign = 'left';
  font(92, 600);
  text(date, left - 4, 968, '#fff');
  font(33);
  const way = Math.abs(star.ageThen) < 3 ? ' 근처를 지나고 있습니다.' : star.ageThen > 0 ? ' 너머를 날고 있습니다.' : ' 쪽으로 날고 있습니다.';
  text('이날 지구를 떠난 빛은 지금 ' + star.name + way, left, 1032, '#ffe3b5');

  ctx.fillStyle = '#ffffff30';
  ctx.fillRect(left, 1082, W - left * 2, 1);
  [
    ['그날의 달', moon.name],
    life.days >= 365 ? ['태양을 돈 횟수', life.laps.toFixed(1) + '바퀴'] : ['태어난 지', life.days ? life.days + '일' : '오늘'],
    ['별까지의 거리', '약 ' + star.distance.toFixed(1) + '광년'],
  ].forEach(([key, value], i) => {
    const x = left + i * 322;
    font(24);
    text(key, x, 1142, '#93a9c6');
    font(40, 600);
    text(value, x, 1196, '#fff');
  });
  font(21);
  text('달의 모양과 별의 거리는 계산값, 별의 색은 관측값 기준, 구도는 연출입니다.', left, 1286, '#7389a7');
  return new Promise((done) => canvas.toBlob(done, 'image/png'));
}
