import { HelioVector, RotateVector, Rotation_EQJ_ECL, SearchGlobalSolarEclipse,
  SearchLunarEclipse } from './vendor/astronomy.mjs';

const planets = [
  ['Mercury', '수성', 87.97, '#c4b4a3'], ['Venus', '금성', 224.7, '#f5c281'],
  ['Earth', '지구', 365.26, '#71b3ff'], ['Mars', '화성', 686.98, '#ff8463'],
  ['Jupiter', '목성', 4332.59, '#e2a77a'], ['Saturn', '토성', 10759, '#f7da92'],
  ['Uranus', '천왕성', 30687, '#89e9ef'], ['Neptune', '해왕성', 60190, '#739aff'],
];
const day = 86400000;
const rotation = Rotation_EQJ_ECL();
const iso = t => new Date(t).toISOString().slice(0,16);
const typeName = { total:'개기', partial:'부분', annular:'금환', penumbral:'반영' };

export function position(name, ms) {
  const { x, y, z } = RotateVector(rotation, HelioVector(name, new Date(ms)));
  return { longitude: Math.atan2(y, x), radius: Math.hypot(x, y, z) };
}
export function eclipses(ms) {
  // Search from before the syzygy since greatest eclipse can precede or
  // follow the phase time by several minutes.
  const date = new Date(ms-day);
  return [SearchGlobalSolarEclipse, SearchLunarEclipse].map(search => {
    const found = search(date);
    return found.peak.date.getTime() < ms ? search(new Date(ms+day)) : found;
  }).map((e, i) => ({
    lunar: !!i, label: typeName[e.kind] + (i ? '월식' : '일식'), peak: e.peak.date.getTime(), kind: e.kind,
  }));
}

// A schematic replay shows the difference between solar and lunar shadowing.
// Only the event type and UTC peak are from the ephemeris.
function shadow(ctx, event, phase, radius) {
  const {kind, lunar} = event;
  const size = lunar ? 2.6 : kind === 'annular' ? .90 : 1.04;
  const dy = kind === 'partial' ? size - .08 : kind === 'penumbral' ? size + .55 : 0;
  const disk = (x,y,r,color) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x*radius,y*radius,r*radius,0,2*Math.PI); ctx.fill();
  };
  const halo = ctx.createRadialGradient(0,0,radius*.95,0,0,radius*2.4);
  halo.addColorStop(0, lunar ? '#8494b933' : '#ffdf9dcc');
  halo.addColorStop(1, 'transparent');
  disk(0,0,2.5,halo);
  disk(0,0,1,lunar ? '#cccac6' : '#fff3b7');
  if (lunar) ctx.clip();
  const dx = (phase*2-1) * (size+1.3);
  if (lunar) disk(dx,dy,size+.85,'#251e2266');
  disk(dx,dy,size,lunar ? '#762912f5' : '#030712');
}

export function mount(host, signal) {
  host.innerHTML = `<section class="chronos">
    <div class="orrery">
      <canvas aria-label="태양 북쪽에서 본 행성 궤도"></canvas>
      <button class="scale">내행성 확대</button>
      <output></output>
    </div>
    <aside>
      <small>EPHEMERIS / UTC</small><h2>시간 여행</h2>
      <label>기준 시각 · 세계시<input type="datetime-local" min="1900-01-01T00:00" max="2100-12-31T23:59"></label>
      <div class="timeline"><button class="today">지금</button><button class="play">재생</button>
      <select aria-label="시간 배속"><option value="-30">−30일/초</option><option value="1">1일/초</option>
        <option value="10" selected>10일/초</option><option value="90">90일/초</option></select></div>
      <p class="explanation"></p>
      <h3>다음 천문 현상</h3><div class="events"></div>
      <p>전 지구 기준 최대 식 시각입니다. 관측 지역에 따라 보이지 않을 수 있습니다.</p>
      <a href="https://eclipse.gsfc.nasa.gov/" target="_blank" rel="noopener">NASA 식 목록 ↗</a>
    </aside>
  </section>`;
  const q = sel => host.querySelector(sel);
  const canvas = q('canvas'), ctx = canvas.getContext('2d');
  const date = q('input'), output = q('output'), play = q('.play'), scale = q('.scale');
  const min = Date.parse(date.min+'Z'), max = Date.parse(date.max+'Z');
  let ms = Date.now(), playing = false, inner = false, event, eventStart, next = [], last, raf;
  let earliest, drawn;
  const paths = planets.map(([id,,period]) => Array.from({ length: 200 },
    (_, i) => position(id, Date.UTC(2000,0,1)+period*day*i/200)));
  function updateEvents() {
    next = eclipses(ms);
    // The previous pair bounds the interval for reverse playback.
    let previous = eclipses(ms - 220*day);
    earliest = ms - 220*day;
    while (previous.some(e => e.peak < ms)) {
      earliest = Math.max(...previous.filter(e => e.peak < ms).map(e => e.peak));
      previous = eclipses(earliest + day);
    }
    q('.events').replaceChildren(...next.map(e => {
      const btn = document.createElement('button');
      btn.textContent = e.label + '  ·  ' + iso(e.peak).replace('T',' ') + ' ↗';
      btn.onclick = () => {
        stop();
        event = e;
        eventStart = performance.now();
        ms = e.peak;
        date.value = iso(ms);
        scale.textContent = '궤도 지도';
        q('h3').textContent = '천문 현상 선택';
        q('.explanation').textContent = '진행 과정을 단순화한 모식도입니다. 식의 종류와 최대 시각만 계산값이며 크기·진행 방향·재생 시간은 연출했습니다.';
      };
      return btn;
    }));
  }
  function map() {
    event = null;
    q('h3').textContent = '다음 천문 현상';
    scale.textContent = inner ? '전체 궤도' : '내행성 확대';
    q('.explanation').textContent = 'Astronomy Engine으로 계산한 태양 중심 황경과 거리입니다. 궤도 간격은 압축했고 행성 크기는 확대했습니다.';
  }
  function stop() {
    playing = false;
    play.textContent = '재생';
  }
  function set(value) {
    stop(); map();
    ms = Math.max(min, Math.min(max,value));
    date.value = iso(ms);
    updateEvents();
  }
  date.onfocus = stop;
  date.onchange = () => set(date.validity.valid && date.value ? Date.parse(date.value+'Z') : ms);
  q('.today').onclick = () => set(Date.now());
  scale.onclick = () => { if (!event) inner = !inner; map(); updateEvents(); };
  play.onclick = () => {
    if (playing) return stop();
    map();
    updateEvents();
    playing = true;
    play.textContent = '정지';
  };
  set(ms);
  function draw(now) {
    raf = requestAnimationFrame(draw);
    const elapsed = Math.min(.1,(now-(last || now))/1000);
    last = now;
    if (playing) {
      ms += elapsed*day*Number(q('select').value);
      if (ms >= max || ms <= min) set(ms);
      date.value = iso(ms);
      if (ms <= earliest || next.some(e => ms > e.peak)) updateEvents();
    }
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio,2);
    const state = [ms, inner, w, h, dpr].join('/');
    if (!event && drawn === state) return;
    drawn = event ? null : state;
    if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {
      canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.save();
    ctx.translate(w/2,h/2);
    const extent = Math.min(w,h)*.425;
    if (event) {
      shadow(ctx,event,((now-eventStart)%10000)/10000,extent*.54);
      output.textContent = event.label+' · '+iso(ms).replace('T',' ')+' UTC · 모식도';
    } else {
      const xy = ({ longitude, radius }) => {
        const r = extent * Math.log1p(radius*3) / Math.log1p((inner?1.8:31)*3);
        return [r*Math.cos(longitude), -r*Math.sin(longitude)];
      };
      const count = inner ? 4 : 8;
      ctx.strokeStyle = '#637f9f66';
      for (let i=0; i<count; i++) {
        ctx.beginPath();
        for (const point of paths[i]) ctx.lineTo(...xy(point));
        ctx.closePath();ctx.stroke();
      }
      ctx.fillStyle = '#ffe8bc'; ctx.shadowColor = '#ff982e'; ctx.shadowBlur = 18;
      ctx.beginPath();ctx.arc(0,0,8,0,Math.PI*2);ctx.fill();
      ctx.shadowBlur = 0;
      ctx.font = '12px system-ui';
      const labels = [];
      for (let i=0; i<count; i++) {
        const [name,label,,color] = planets[i];
        const [x,y] = xy(position(name,ms));
        ctx.fillStyle = color;
        ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();
        const tx = x + (x>0 ? -ctx.measureText(label).width-9 : 9);
        let ty = y+4;
        while (labels.some(([a,b]) => Math.abs(tx-a)<36 && Math.abs(ty-b)<15)) ty+=16;
        labels.push([tx,ty]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#050910';
        ctx.strokeText(label,tx,ty);
        ctx.fillText(label,tx,ty);
      }
      output.textContent = iso(ms).replace('T',' ')+' UTC';
    }
    ctx.restore();
  }
  signal.addEventListener('abort', () => cancelAnimationFrame(raf), { once: true });
  raf = requestAnimationFrame(draw);
}
