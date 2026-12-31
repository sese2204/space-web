function photo(id, mission, title, description, credit = 'NASA/JPL-Caltech/Space Science Institute') {
  return {
    id,
    kind: 'photo',
    mission,
    title,
    description,
    credit,
    file: id + '.webp',
    source: 'https://images.nasa.gov/details/' + id,
  };
}

export const fieldNotes = {
  rings: photo(
    'PIA08294',
    'CASSINI',
    '토성의 F 고리',
    '카시니가 촬영한 가느다란 F 고리의 중심부입니다. 서로 갈라지는 밝은 선들을 따라가 보세요.',
  ),
  earth: photo(
    'iss040e124583',
    'ISS · EXPEDITION 40',
    '오로라를 내려다보다',
    '우주정거장이 뉴질랜드 근처의 밤을 지날 때 아래를 향해 촬영했습니다.',
    'NASA · Alexander Gerst',
  ),
  saturn: photo(
    'PIA21348',
    'CASSINI',
    '토성의 육각형',
    '둥근 구름 띠들 사이에서 북극을 에워싼 여섯 변을 찾아보세요.',
  ),
  mars: photo(
    'PIA19400',
    'CURIOSITY · 2015',
    '게일 분화구의 일몰',
    '큐리오시티의 왼쪽 마스트 카메라가 촬영한 일몰입니다. 태양 주변의 푸른색에 주목해 보세요.',
    'NASA/JPL-Caltech/MSSS',
  ),
  enceladus: photo(
    'PIA11688',
    'CASSINI',
    '줄지어 솟는 얼음 분출',
    '남극 근처의 갈라진 틈 ‘호랑이 줄무늬’를 따라 얼음 알갱이와 수증기가 솟습니다. 가까이서 찍은 사진 두 장을 이어 붙였습니다.',
    'NASA/JPL/Space Science Institute',
  ),
  io: photo(
    'PIA01081',
    'GALILEO · 1997',
    '이오의 분연주',
    '왼쪽 가장자리의 푸른 빛이 필란 파테라에서 140km 높이로 솟은 분연주입니다. 근적외선을 섞은 합성 사진이라 눈으로 보는 색과 다릅니다.',
    'NASA/JPL/University of Arizona',
  ),
  departure: photo(
    'PIA01967',
    'VOYAGER 1 · 1977',
    '초승달 모양의 지구와 달',
    '1977년 9월 18일, 약 1,166만 km 밖에서 보이저 1호가 두 천체를 한 장에 담았습니다.',
    'NASA/JPL',
  ),
  flyby: photo(
    'PIA00024',
    'VOYAGER 1 · 1980',
    '토성과 두 위성',
    '1980년 11월 3일, 토성에서 약 1,300만 km 떨어진 곳에서 테티스와 디오네를 함께 담았습니다.',
    'NASA/JPL',
  ),
  dot: photo(
    'PIA23645',
    'VOYAGER 1 · 1990',
    '창백한 푸른 점',
    '빛줄기 속 작은 점이 지구입니다. 보이저 1호의 촬영 30주년을 맞아 2020년에 다시 처리한 사진입니다.',
    'NASA/JPL-Caltech',
  ),
};

// Where a photograph's caption asks people to look. Every point was found by
// enlarging the original: `at` is its place across and down the picture (0–1),
// `span` the share of the picture's width that then fills the screen's short
// side. `mark` names something too small to recognise without pointing at it.
export const focuses = {
  'as11-40-5903': { at: [.516, .098], span: .2, label: '헬멧 속 풍경' },
  GSFC_20171208_Archive_e001828: { at: [.394, .366], span: .34, label: '봉우리의 바위' },
  PIA14642: { at: [.497, .56], span: .28, label: '분출 기둥' },
  PIA11688: { at: [.34, .6], span: .26, label: '분출 기둥' },
  PIA01081: { at: [.085, .577], span: .24, label: '분연주' },
  // Checked against NASA's annotated version of the same mosaic.
  PIA17172: { at: [.614, .7226], span: .1, label: '지구 찾기', mark: '지구와 달' },
  PIA23645: { at: [.5946, .5196], span: .14, label: '지구 찾기', mark: '지구' },
  GSFC_20171208_Archive_e001507: { at: [.125, .395], span: .3, label: '플레어' },
  PIA00022: { at: [.579, .775], span: .32, label: '흰 소용돌이' },
  PIA02982: { at: [.532, .543], span: .2, label: '칼데라' },
  southern_ring_nebula: { at: [.748, .485], span: .12, label: '가운데 두 별' },
  iss042e099123: { at: [.787, .36], span: .32, label: '로봇 팔' },
};
