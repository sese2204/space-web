// The places one can land on, and what is known of the craft that go there.
export const sites = {
  mars: { name: '예제로 · 착륙지 동쪽', code: 'MRO · HiRISE 실측 지형', lander: 'viking', units: ['lander', 'rover', 'heli', 'walk'], exposure: 0.95,
    // Two real pits in the HiRISE picture, measured on it.
    sight: { x: -131, z: 165, across: 40, high: 26, name: '겹친 구덩이', fact: '지름 약 16 m와 23 m · 온전한 작은 쪽이 나중에 생겼습니다' } },
  moon: { name: '고요의 바다', code: 'LRO · LROC 실측 지형', lander: 'eagle', units: ['lander', 'walk'], exposure: 0.95, goal: '아폴로 11호 착륙 지점' },
  mercury: { name: '수성의 낮', code: '가상 지형', lander: 'viking', units: ['lander'], exposure: 0.85,
    thrift: true, rule: '공기가 없어 연료로만 속도를 줄입니다. 아끼면 점수가 더해집니다.' },
  venus: { name: '금성의 용암 평원', code: '가상 지형', lander: 'viking', units: ['lander'], exposure: 0.95, lasts: 300, from: 70,
    rule: '장비가 달아오르기 전에, 서늘할 때 내리면 점수가 더해집니다.' },
};
export const labels = { lander: '착륙선', rover: '로버', heli: '헬리콥터', walk: '걷기' };
export const weigh = { eagle: 7000, viking: 600, rover: 1025, heli: 1.8 }; // kilograms, about
export const bulk = { eagle: 2.6, viking: 1.4, rover: 1.7, heli: 0.5, stage: 3.4 }; // metres nobody can enter
