import { journal } from './journal.js';
import { createArchive } from './archive.js';
import { observations } from './observations.js';
import { placeName, highlights } from './lobby.js';

function record(region, id, mission, title, description, credit, source) {
  return { region, id, mission, title, description, credit, kind: 'photo',
    file: id + '.webp', source: source || 'https://images.nasa.gov/details/' + id };
}
export const crew = [
  record('ISS', 'iss038e013587', 'EXPEDITION 38', '큐폴라의 일곱 창',
    '국제우주정거장 관측실에서 내려다본 구름입니다. 확대해서 창문마다 다른 지구의 빛깔을 살펴보세요.', 'NASA'),
  record('ISS', 'iss039e005387', 'EXPEDITION 39', '지구를 내려다보며',
    '창 너머로 우주정거장의 일부가 보입니다. 푸른 바다와 황토색 해안선이 맞닿는 곳을 따라가 보세요.', 'NASA'),
  record('ISS', 'iss042e099123', 'EXPEDITION 42', '궤도 위의 야간 근무',
    '어두운 큐폴라 내부에서 오른쪽 창 너머로 로봇 팔이 모습을 드러냅니다.', 'NASA'),
  record('MOON', 'AS11-37-5449', 'APOLLO 11 · EAGLE', '이글의 왼쪽 창',
    '달에 착륙한 직후 닐 암스트롱의 창을 통해 남쪽을 바라본 사진입니다. 창 아래로 고요의 바다가 펼쳐집니다.',
    'NASA/JSC · Project Apollo Archive', 'https://commons.wikimedia.org/wiki/File:AS11-37-5449_(21657391936).jpg'),
  observations.mars.find(r => r.kind === 'panorama'),
];
export const sky = [
  record('NGC 3324', 'carina_nebula', 'WEBB · NIRCam', '용골자리의 우주 절벽',
    '바위처럼 솟은 부분은 먼지와 가스입니다. 근적외선으로 드러난 별과 기둥 끝의 밝은 테두리를 찾아보세요.', 'NASA, ESA, CSA, STScI'),
  record('NGC 3132', 'southern_ring_nebula', 'WEBB · NIRCam / MIRI', '남쪽 고리 성운',
    '왼쪽은 근적외선, 오른쪽은 중적외선으로 담았습니다. 중심부의 두 별과 별이 내보낸 먼지 고리를 비교해 보세요.', 'NASA, ESA, CSA, STScI'),
  record('M42', 'PIA01322', 'HUBBLE × SPITZER', '오리온의 별 탄생지',
    '두 우주망원경의 관측 자료를 합성했습니다. 중심의 빛나는 별과 바깥쪽 먼지 구름을 확대해 보세요.', 'NASA/JPL-Caltech/STScI'),
  record('NGC 4038 / 4039', 'GSFC_20171208_Archive_e001327', 'HUBBLE', '충돌하는 안테나 은하',
    '두 은하가 서로 파고드는 사이로 푸르게 빛나는 젊은 별 무리와 어두운 먼지 띠가 겹칩니다.', 'NASA/ESA'),
];

// Keep each viewer scoped to its destination, including when opened from a pin.
const windows = {
  earth: crew.filter(r => r.region === 'ISS'),
  moon: crew.filter(r => r.region === 'MOON'),
};
const photos = Object.fromEntries(Object.entries(observations).map(([id, records]) =>
  [id, records.filter(r => r.kind === 'photo')]));

const weather = {
  sun:['태양 홍염','태양 가장자리의 플라스마','weather-sun'],
  earth:['오로라의 밤','번개와 궤도 일출','weather-earth'],
  mars:['푸른 일몰','해 둘레에 번지는 푸른빛','weather-mars'],
  moon:['지구돋이','달 궤도에서 본 지구','weather-moon'],
  jupiter:['대적점 비행','보이저 사진 속 소용돌이','weather-jupiter'],
  saturn:['북극의 육각형','카시니 사진 속 제트류','weather-saturn'],
  titan:['메테인 비','안개 속 호수','weather-titan'],
  enceladus:['얼음 분수','남극의 분출 기둥','weather-enceladus'],
  io:['화산 분출','빛나는 분연주','weather-io'],
  neptune:['폭풍 속으로','보이저 사진 속 대흑점','weather-neptune'],
};

export function activitiesFor(id) {
  if (!id || id === 'system') return [
    { type: 'birthday', title: '내가 태어난 날의 우주', note: '그날 떠난 빛을 타고 별까지', cover: 'birthday' },
    { type: 'hole', title: '블랙홀 접근', note: '중력 렌즈 · 시간 지연', cover: 'hole' },
    { type: 'voyager', title: '보이저 1호', note: '1977–2012 · 실제 기록', cover: 'voyager' },
    { type: 'compare', title: '우주 규모 비교', note: '달에서 베텔게우스까지', cover: 'compare' },
    { type: 'time', title: '시간 여행', note: '2035년 고성 개기일식까지', cover: 'time' },
    { title: '심우주 사진', note: '성운과 은하 · 4장', records: sky },
  ];
  const items = [];
  if (id === 'earth') items.push({type:'scale', title:'우주 끝까지', note:'내 위치에서 줌아웃', cover: 'scale'});
  if (id === 'earth') items.push({type:'eva',title:'우주 유영',note:'ISS 외부 · 자유 비행',cover: 'eva'});
  if (id === 'saturn') items.push({type:'rings',title:'고리 사이 비행',note:'얼음 입자 · 3D',cover: 'rings'});
  const mars = id === 'mars';
  if (mars || id === 'moon') {
    const view = mars ? observations.mars.find(r => r.kind === 'panorama') : windows.moon[0];
    items.push({
      type: 'land', title: mars ? '화성 자유 탐험' : '달 착륙과 산책', note: mars ? '착륙선 · 로버 · 헬리콥터' : '직접 착륙 · 저중력 점프',
      site: id, view, cover: 'land-' + id,
    });
    if (mars) {
      const clip = observations.mars.find(r => r.kind === 'video');
      items.push(
        { title: '로버에서 본 화성', note: '360° 파노라마 · 현장음', records: [view] },
        { title: '착륙 영상', note: '퍼서비어런스 · 39초', records: [clip], followUp: view },
      );
    }
  }
  if (weather[id]) {
    const [title,note,cover] = weather[id];
    items.push({type:'weather',site:id,title,note,cover});
  }
  if (id === 'venus' || id === 'mercury') {
    items.push({type:'land',site:id,title:'직접 착륙하기',note:id === 'venus' ? '464 °C · 버틸 시간 5분' : '대기 없는 하강',cover:'land-'+id});
  }
  if (id === 'pluto' || id === 'uranus') {
    items.push({type:'flyby',site:id,title:id === 'pluto' ? '명왕성 스쳐 가기' : '고리 곁을 지나',note:id === 'pluto' ? '하트에서 푸른 안개까지' : '보이저 2호의 길 · 역광의 고리',cover:'flyby-'+id});
  }
  if (windows[id]) items.push({
    title: id === 'earth' ? '우주정거장 창밖' : '달 착륙선 창밖',
    note: id === 'earth' ? 'ISS 큐폴라 · 3장' : '아폴로 11호 · 1장', records: windows[id],
  });
  const list = photos[id];
  const album = { mars: '궤도선 · 로버', moon: '아폴로 · 궤도선', earth: '우주에서 본 지구' };
  items.push({
    title: list.length === 1 ? list[0].title : '실제 촬영 사진',
    note: list.length === 1 ? list[0].mission + ' · 사진' : (album[id] || '촬영 기록') + ' · ' + list.length + '장',
    records: list,
  });
  return items;
}

/** Every trip there is, with the place it belongs to. */
export const allTrips = () => ['system', ...Object.keys(observations)].flatMap((at) =>
  activitiesFor(at).filter((a) => a.type).map(({ type }) => ({ at, type })));

/** The type and starting point named by an address such as `weather/300`. */
export function tripStart(trip) {
  const [type, at] = trip.split('/');
  return { type, start: at === undefined ? undefined : at.length === 8 ? at : +at / 1000 };
}

/** Names an open trip by its planet, type and starting point. */
export const tripKey = ({ station, trip }) => (trip ? station + '/' + trip : null);

/** The album a photo is opened in, looking near `station` first. */
export function findPhoto(station, id) {
  const wanted = id.toLowerCase();
  const near = activitiesFor(station === 'system' ? undefined : station);
  const albums = [near, activitiesFor(), ...Object.keys(observations).map(activitiesFor)].flat().filter(a => a.records);
  for (const { records, followUp } of albums) {
    const list = followUp ? [...records, followUp] : records;
    const index = list.findIndex(r => r.id.toLowerCase() === wanted);
    if (index >= 0) return { list, index };
  }
}

// Their sky is painted once into graphics memory, so it does not come back with
// a restored context. Both can be reopened where they stood; trips that would
// lose someone's progress carry on without it instead.
const repainted = ['hole', 'scale'];

export function createExplorer(root, onView, onChange) {
  const archive = createArchive(root, onView, onChange);
  const dialog = root.querySelector('.explore');
  const workspace = dialog.querySelector('.workspace');
  const container = root.querySelector('.activities');
  let controller, items, running, place;
  const here = () => root.querySelector('.station').dataset.body;
  function refreshVisits() {
    items?.forEach((item,i)=>{
      const key = 'trip/'+here()+'/'+item.type;
      const visited = item.records ? item.records.some(r=>journal.has('photo/'+r.id)) : journal.has(key);
      const button = container.children[i];
      button.classList.toggle('seen',visited);
      button.setAttribute('aria-label',item.title+' · '+item.note+(visited?' · 방문한 곳':''));
    });
  }
  const viewer = root.querySelector('.viewer');
  viewer.addEventListener('close',refreshVisits);
  // The trip's own picture stands in until the trip can be seen. It covers the
  // half-built controls too.
  const wait = document.createElement('div');
  wait.className = 'wait';
  wait.hidden = true;
  wait.innerHTML = '<img alt=""><p role="status"></p><i></i>';
  dialog.append(wait);
  let fading;
  function showWait(item, at) {
    clearTimeout(fading);
    const art = highlights.find((h) => h.at === at && h.type === item.type)?.art;
    wait.querySelector('img').src = './media/' + (art ? 'poster/' + art : 'thumb/' + item.cover) + '.webp';
    wait.querySelector('p').textContent = item.title;
    wait.classList.remove('gone');
    wait.hidden = false;
  }
  function hideWait() {
    wait.classList.add('gone');
    fading = setTimeout(() => (wait.hidden = true), 500);
  }
  // `trip` is the trip as the address names it.
  async function launch(item, at, trip, start, seamless) {
    if (item.records) {
      archive.open(item.followUp ? [...item.records, item.followUp] : item.records);
      return;
    }
    place = at;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    dialog.querySelector('#activity-title').textContent = placeName(at) + '  /  ' + item.title;
    dialog.classList.toggle('seamless', !!seamless);
    workspace.innerHTML = '';
    workspace.dataset.at = at; // not always the place on screen: see the lobby
    if (!seamless) showWait(item, at);
    running = tripKey({ station: at, trip });
    if (!dialog.open) dialog.showModal();
    // Space must not press the close button while the trip is loading.
    dialog.focus({ preventScroll: true });
    onView();
    try {
      if (item.type === 'land') {
        const module = await import('./expedition.js');
        if (!signal.aborted) await module.mount(workspace, signal, item, list => archive.open(list));
      } else {
        const module = await import('./voyage.js');
        if (!signal.aborted) await module.mount(workspace, signal, item, list => archive.open(list), start);
      }
      if (!signal.aborted) {
        hideWait();
        journal.mark('trip/'+at+'/'+item.type);
        refreshVisits();
      }
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      controller.abort();
      wait.hidden = true;
      workspace.innerHTML = '<p class="exp-message">화면을 열 수 없습니다. 연결과 그래픽 지원을 확인해 주세요.</p>';
    }
  }
  workspace.addEventListener('webglcontextrestored', () => {
    const item = running && tripAt(place, running.split('/')[1]);
    if (!repainted.includes(item?.type)) return;
    const progress = +workspace.querySelector('.flight-track input').value;
    launch(item, place, running.split('/').slice(1).join('/'), progress);
  }, true);
  dialog.querySelector('.leave').onclick = () => dialog.close();
  dialog.onclose = () => {
    if (dialog.open) return;
    controller?.abort();
    wait.hidden = true;
    workspace.replaceChildren();
    onView();
    onChange({ trip: null });
  };

  function setStation(body) {
    items = activitiesFor(body.id);
    container.replaceChildren(...items.map(item => {
      const button = document.createElement('button');
      button.className = 'activity';
      button.setAttribute('aria-haspopup', 'dialog');
      button.innerHTML = '<img alt=""><span><strong></strong><small></small></span><i aria-hidden="true"></i>';
      const img = button.querySelector('img');
      img.src = './media/thumb/' + (item.cover || item.records[0].id) + '.webp';
      button.querySelector('strong').textContent = item.title;
      button.querySelector('small').textContent = item.note;
      button.classList.toggle('live', !item.records);
      button.onclick = () => begin(item, body.id || 'system');
      return button;
    }));
    refreshVisits();
  }
  function showPoi(poi) {
    const item = items.find(a => a.records?.some(r => r.poi === poi.id));
    if (item) archive.open(item.records, item.records.findIndex(r => r.poi === poi.id));
  }
  const tripAt = (at, type) => activitiesFor(at).find((a) => a.type === type);
  function begin(item, at) {
    launch(item, at, item.type);
    if (!item.records) onChange({ station: at, trip: item.type });
  }
  // `from` is how the camera last saw the globe, so the trip can pick it up
  // exactly as it was left.
  function zoomOut(from) {
    const item = items.find(a => a.type === 'scale');
    if (item && !root.querySelector('dialog[open]')) {
      const trip = item.type+'/207';
      launch({ ...item, from },'earth',trip,.207,true);
      onChange({ trip });
    }
  }
  /** Closes whatever an address no longer includes. */
  function leave(view) {
    if (viewer.open && !view.photo) viewer.close();
    if (dialog.open && tripKey(view) !== running) dialog.close();
  }
  /** Opens whatever an address includes that is not open yet. */
  function enter({ station, trip, photo }) {
    if (trip && !dialog.open) {
      const { type, start } = tripStart(trip);
      launch(tripAt(station, type), station, trip, start);
    }
    const found = photo && findPhoto(station, photo);
    // A trip lends out one photo at a time; an album can be paged through.
    if (found) archive.show(...(trip ? [[found.list[found.index]], 0] : [found.list, found.index]));
  }
  /** Asks an open trip to put away its own card first, as Escape does. */
  function back() {
    return dialog.open && !dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
  }
  /** Opens a trip of any place, whichever is on screen. */
  function beginAt({ at, type, with: options }) {
    begin({ ...tripAt(at, type), ...options }, at);
  }
  return { setStation, showPoi, zoomOut, leave, enter, back, begin: beginAt };
}
