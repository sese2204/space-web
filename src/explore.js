import { createArchive } from './archive.js';
import { observations } from './observations.js';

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

export function activitiesFor(id) {
  if (!id) return [
    { type: 'time', title: '시간 여행', note: '행성 궤도 · 일식과 월식', cover: 'PIA17172' },
    { title: '심우주 사진', note: '성운과 은하 · 4장', records: sky },
  ];
  const items = [];
  const mars = id === 'mars';
  if (mars || id === 'moon') {
    const view = mars ? observations.mars.find(r => r.kind === 'panorama') : windows.moon[0];
    items.push({
      type: 'surface', title: '지표 탐험', note: mars ? '예제로 분화구 · 3D' : '고요의 바다 · 3D',
      site: id, view, cover: id + '-terrain',
    });
    if (mars) {
      const clip = observations.mars.find(r => r.kind === 'video');
      items.push(
        { title: '로버에서 본 화성', note: '360° 파노라마 · 현장음', records: [view] },
        { title: '착륙 영상', note: '퍼서비어런스 · 39초', records: [clip], followUp: view },
      );
    }
  }
  if (windows[id]) items.push({
    title: id === 'earth' ? '우주정거장 창밖' : '달 착륙선 창밖',
    note: id === 'earth' ? 'ISS 큐폴라 · 3장' : '아폴로 11호 · 1장', records: windows[id],
  });
  const list = photos[id];
  const album = { mars: '궤도선', moon: '아폴로 · 궤도선', earth: '우주에서 본 지구' };
  items.push({
    title: list.length === 1 ? list[0].title : '실제 촬영 사진',
    note: list.length === 1 ? list[0].mission + ' · 사진' : (album[id] || '촬영 기록') + ' · ' + list.length + '장',
    records: list,
  });
  return items;
}

export function createExplorer(root, onView) {
  const archive = createArchive(root, onView);
  const dialog = root.querySelector('.explore');
  const workspace = dialog.querySelector('.workspace');
  const container = root.querySelector('.activities');
  let controller, items;
  async function launch(item, label) {
    if (item.records) {
      archive.open(item.followUp ? [...item.records, item.followUp] : item.records);
      return;
    }
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    dialog.querySelector('#activity-title').textContent = label + '  /  ' + item.title;
    workspace.innerHTML = '<p class="exp-message" role="status">관측 자료를 준비하고 있습니다…</p>';
    dialog.showModal();
    onView();
    try {
      if (item.type === 'surface') {
        const module = await import('./surface.js');
        if (!signal.aborted) await module.mount(workspace, signal, item.site, () => archive.open([item.view]));
      } else {
        const module = await import('./clock.js');
        if (!signal.aborted) module.mount(workspace, signal);
      }
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      controller.abort();
      workspace.innerHTML = '<p class="exp-message">화면을 열 수 없습니다. 연결과 그래픽 지원을 확인해 주세요.</p>';
    }
  }
  dialog.querySelector('.leave').onclick = () => dialog.close();
  dialog.onclose = () => {
    if (dialog.open) return;
    controller?.abort();
    workspace.replaceChildren();
    onView();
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
      if (item.site === 'mars') img.className = 'mars-relief';
      button.querySelector('strong').textContent = item.title;
      button.querySelector('small').textContent = item.note;
      button.onclick = () => launch(item, body.label);
      return button;
    }));
  }
  function showPoi(poi) {
    const item = items.find(a => a.records?.some(r => r.poi === poi.id));
    if (item) archive.open(item.records, item.records.findIndex(r => r.poi === poi.id));
  }
  return { setStation, showPoi };
}
