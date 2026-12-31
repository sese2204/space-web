import { fieldNotes } from './field-notes.js';
// NASA Image and Video Library asset IDs double as stable local filenames.
// A surface marker opens its own record inside the station's collection.
const jpl = 'NASA/JPL';
const cassini = 'NASA/JPL/Space Science Institute';
function photo(id, mission, title, description, credit, poi) {
  return { id, mission, title, description, credit, poi, kind: 'photo',
    file: id + '.webp', source: 'https://images.nasa.gov/details/' + id };
}

export const observations = {
  sun: [
    photo('GSFC_20171208_Archive_e001507', 'SDO · 2013', '태양 가장자리의 섬광',
      '왼쪽의 밝은 점이 M5.7급 플레어입니다. 눈에 보이지 않는 극자외선 관측값을 청록색으로 표현했습니다.', 'NASA/Goddard/SDO'),
  ],
  mercury: [
    photo('PIA12051', 'MESSENGER', '수성의 두 얼굴',
      '탐사선이 다가갈 때 본 초승달 모양과 멀어지며 본 넓은 평원을 색을 강조한 모자이크로 비교해 보세요.', 'NASA/JHUAPL/Smithsonian Institution/Carnegie Institution of Washington'),
  ],
  venus: [
    photo('PIA23791', 'MARINER 10 · 1974', '구름에 갇힌 금성',
      '주황색과 자외선 필터로 찍은 구름층을 합성했습니다. 오른쪽은 구름의 흐름을 드러내려고 대비를 높인 모습입니다.', 'NASA/JPL-Caltech'),
  ],
  earth: [
    photo('as17-148-22727', 'APOLLO 17 · 1972', '푸른 구슬',
      '달을 향하던 아폴로 17호에서 본 지구입니다. 지중해부터 남극의 얼음까지 한 프레임에 담겼습니다.', 'NASA'),
    photo('iss009e15488', 'ISS · EXPEDITION 09 · 2004', '아마존의 두 물줄기',
      '브라질 마나우스 인근입니다. 짙은 네그루강과 흙빛 솔리몽이스강이 만나 어디까지 나란히 흐르는지 따라가 보세요.', 'NASA', 'amazon'),
    photo('iss022e005258', 'ISS · EXPEDITION 22 · 2009', '사하라의 모래 바다',
      '국제우주정거장에서 내려다본 니제르 테네레 사막입니다. 바람이 만든 모래 언덕이 물결처럼 이어집니다.', 'NASA', 'sahara'),
    photo('iss037e026714', 'ISS · EXPEDITION 37', '해 질 무렵의 히말라야',
      '지구의 굽은 가장자리 아래로 빛이 남은 능선과 그늘에 잠긴 산골짜기를 찾아보세요.', 'NASA', 'himalaya'),
    photo('sts048-151-250', 'DISCOVERY · STS-48 · 1991', '산호초의 경계선',
      '디스커버리호에서 본 그레이트 배리어 리프 남쪽의 스웨인 암초군입니다. 옅은 푸른색 띠가 대륙붕의 끝을 따라 이어집니다.', 'NASA', 'reef'),
  ],
  moon: [
    photo('as08-14-2383', 'APOLLO 8 · 1968', '지구돋이',
      '달 궤도를 돌던 아폴로 8호에서 망원 렌즈로 포착한 장면입니다. 회색 지평선 위로 지구가 떠오릅니다.', 'NASA'),
    photo('as11-40-5903', 'APOLLO 11 · 1969', '고요의 바다에 남은 발자국',
      '착륙선 이글 근처를 걷는 버즈 올드린을 닐 암스트롱이 촬영했습니다. 헬멧에 비친 풍경을 확대해 보세요.', 'NASA/Neil Armstrong', 'tranq'),
    photo('GSFC_20171208_Archive_e001828', 'LRO · LROC', '티코 중앙봉의 바위',
      '분화구 한가운데 솟은 봉우리를 비스듬히 내려다본 모습입니다. 정상에 걸린 바위의 너비는 약 120m입니다.', 'NASA/GSFC/Arizona State University', 'tycho'),
    photo('PIA00094', 'LUNAR ORBITER', '코페르니쿠스의 안쪽',
      '지름 93km의 충돌구입니다. 울퉁불퉁한 바닥에서 먼 쪽 테두리까지 그림자가 이어집니다.', 'NASA/JPL/USGS', 'copernicus'),
  ],
  mars: [
    {
      id: 'landing', kind: 'video', followUp: 'PIA24264', mission: 'PERSEVERANCE · 2021.02.18', title: '화성에 닿기까지',
      description: '착륙 직전 카메라에 잡힌 예제로 분화구입니다. 흙먼지가 일고 로버가 줄에 매달려 내려옵니다. 음성은 지구 관제실 교신입니다.',
      credit: 'NASA/JPL-Caltech · NASA SVS · 원본 02:31–03:10 발췌', file: 'landing.mp4',
      source: 'https://science.nasa.gov/svs/perseverance-rovers-descent-and-touchdown-on-mars/',
    },
    {
      id: 'PIA24264', kind: 'panorama', mission: 'PERSEVERANCE · MASTCAM-Z · 2021.02.21',
      title: '예제로 분화구에서 둘러보기', poi: 'jezero',
      description: '착륙 사흘 뒤 로버가 촬영한 142장을 이어 붙였습니다. 지평선을 따라 시선을 옮겨 보고 아래로 내려 로버의 몸체를 살펴보세요. 사진이 없는 위쪽 하늘과 발밑은 색으로만 채웠습니다.',
      credit: 'NASA/JPL-Caltech/MSSS/ASU', file: 'PIA24264.jpg',
      // Measured on the file: the pixel row of the horizon, the rows that hold
      // photographs, and the turn (0–1 across) to face first.
      sphere: { horizon: 206, covers: [31, 2090], facing: .43 },
      source: 'https://science.nasa.gov/photojournal/mastcam-zs-first-360-degree-panorama/',
      audio: { file: 'sol1.mp3', credit: 'NASA/JPL-Caltech/LANL/CNES/CNRS/ISAE-Supaero',
        source: 'https://science.nasa.gov/resource/first-audio-recording-of-sounds-on-mars/' },
    },
    photo('PIA02982', 'VIKING 1 · 1978', '올림푸스 몬스',
      '바이킹 1호 궤도선의 사진을 이어 붙인 모자이크입니다. 거대한 순상 화산 한가운데 겹겹이 포개진 칼데라가 보입니다.', jpl, 'olympus'),
    photo('PIA00199', 'VIKING 1', '마리네리스의 지층',
      '마리네리스 협곡의 일부인 칸도르 협곡입니다. 가파른 벽을 따라 켜켜이 쌓인 지층이 드러납니다.', 'NASA/JPL/USGS', 'marineris'),
  ],
  jupiter: [
    photo('PIA00022', 'VOYAGER 1 · 1979', '대적점 속으로',
      '목성의 거대한 폭풍을 가까이서 찍은 모자이크입니다. 타원 가장자리에서 작은 흰 소용돌이로 시선을 옮겨 보세요.', jpl),
  ],
  io: [
    photo('PIA02308', 'GALILEO', '유황빛 이오',
      '자연색으로 표현한 이오입니다. 노란 표면 곳곳에 짙은 화산 지형이 흩어져 있습니다.', 'NASA/JPL/University of Arizona'),
  ],
  europa: [
    photo('PIA19048', 'GALILEO', '얼음을 가르는 선',
      '갈릴레오 탐사선이 촬영한 자료에서 색을 다시 처리했습니다. 얼음 표면을 가로지르는 붉은 선을 따라가 보세요.', 'NASA/JPL-Caltech/SETI Institute'),
  ],
  ganymede: [
    photo('PIA00716', 'GALILEO', '두 시대가 만나는 가니메데',
      '어둡고 충돌구가 많은 곳이 더 오래된 땅입니다. 밝은 부분은 나중에 지각 변형을 겪은 지역입니다.', jpl),
  ],
  callisto: [
    photo('PIA03456', 'GALILEO', '칼리스토의 충돌 흔적',
      '어두운 표면 위에 흰 점처럼 남은 수많은 충돌 흔적을 확대해 보세요.', 'NASA/JPL/DLR'),
  ],
  saturn: [
    photo('PIA17652', 'CASSINI · 2013', '북극 위에서 본 육각형',
      '북극 바로 위에서 내려다본 모습으로 다시 투영한 영상입니다. 입자의 종류를 구분하려고 색을 바꿔 표현했습니다.', 'NASA/JPL-Caltech/SSI/Hampton University'),
    photo('PIA17172', 'CASSINI · 2013', '토성의 그림자에서',
      '태양이 토성 뒤로 숨었을 때 카시니가 촬영한 모자이크입니다. 역광 속에서 희미한 바깥 고리까지 빛나고, 오른쪽 아래 고리 사이의 작은 점이 지구입니다.', 'NASA/JPL-Caltech/SSI'),
  ],
  titan: [
    photo('PIA06230', 'CASSINI', '타이탄의 안개',
      '가시광선 사진을 합친 자연색 사진입니다. 두꺼운 대기가 표면을 가려 가장자리까지 부드럽게 번져 보입니다.', cassini),
  ],
  enceladus: [
    photo('PIA14642', 'CASSINI', '엔셀라두스의 겨울',
      '밝은 얼음 위성 아래 어둠을 확대해 보세요. 겨울에 접어든 남극에서 솟는 희미한 분출 기둥이 보입니다.', 'NASA/JPL-Caltech/Space Science Institute'),
  ],
  uranus: [
    photo('PIA18182', 'VOYAGER 2 · 1986', '천왕성과의 조우',
      '보이저 2호가 지나가며 본 천왕성입니다. 옅은 청록색 대기가 가장자리로 갈수록 어두워집니다.', 'NASA/JPL-Caltech'),
  ],
  neptune: [
    photo('PIA00052', 'VOYAGER 2 · 1989', '가까이에서 본 대흑점',
      '최근접 45시간 전, 약 280만 km 거리에서 촬영했습니다. 어두운 소용돌이 가장자리를 따라 흰 구름이 걸려 있습니다.', jpl),
    photo('PIA01492', 'VOYAGER 2', '해왕성의 대흑점',
      '초록색과 주황색 필터 사진을 합성했습니다. 대흑점 옆으로 길게 늘어진 밝은 구름이 보입니다.', jpl),
  ],
  pluto: [
    photo('PIA19857', 'NEW HORIZONS · 2015', '명왕성의 하트',
      '고해상도 사진 네 장에 랠프 관측기의 색 정보를 더했습니다. 하트처럼 밝은 톰보 영역을 찾아보세요.', 'NASA/JHUAPL/Southwest Research Institute'),
  ],
};

// Keep new mission photos accessible even if WebGL is unavailable.
observations.earth.push(fieldNotes.earth, fieldNotes.departure, fieldNotes.dot);
observations.saturn.push(fieldNotes.saturn, fieldNotes.rings, fieldNotes.flyby);
observations.mars.push(fieldNotes.mars);
// The trips open the first record, so the eruptions themselves come first.
for (const id of ['io','enceladus']) observations[id].unshift(fieldNotes[id]);
