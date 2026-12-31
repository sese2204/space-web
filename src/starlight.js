// Facts for the birthday trip. No rendering here, so Node can test all of it.
import { Body, Equator, GeoVector, Horizon, MoonPhase, Observer } from './vendor/astronomy.mjs';
import { neighbors } from './data/neighbors.js';

const DAY = 86400000;
const HOUR = 3600000;
export const YEAR = 365.25 * DAY;
export const EARLIEST = '1905-01-01';
const seoul = new Observer(37.57, 126.98, 50);

/** 9 pm Korean time on a YYYY-MM-DD date, or null if it is not a usable birthday. */
export function birthMoment(value, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(value + 'T12:00:00Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) return null;
  return value < EARLIEST || ms - 21 * HOUR > now ? null : ms;
}

/** The named star whose light has been travelling for the closest to one lifetime. */
export function birthStar(birth, now = Date.now()) {
  const age = Math.max(0, (now - birth) / YEAR);
  const star = neighbors.reduce((best, s) => (Math.abs(s[0] - age) < Math.abs(best[0] - age) ? s : best));
  const [distance, name, constellation, ra, dec] = star;
  const left = now - distance * YEAR;
  const next = neighbors.find((s) => s !== star && s[0] > age + 0.02);
  return {
    name,
    constellation,
    ra,
    dec,
    distance,
    left: new Date(left).getUTCFullYear(),
    ageThen: (left - birth) / YEAR,
    next: next && {
      name: next[1], constellation: next[2], ra: next[3], dec: next[4], distance: next[0],
      year: new Date(birth + next[0] * YEAR + 9 * 3600000).getUTCFullYear(),
    },
  };
}

/** Picks a Korean particle by the last syllable, ignoring a bracketed alias. */
export function josa(word, closed, open) {
  const code = word.replace(/\(.*\)$/, '').trimEnd().slice(-1).charCodeAt(0) - 0xac00;
  return word + (code >= 0 && code < 11172 && code % 28 ? closed : open);
}

const phases = ['삭', '초승달', '상현달', '차오르는 달', '보름달', '기우는 달', '하현달', '그믐달'];
export function moonOn(ms) {
  const angle = MoonPhase(new Date(ms));
  // The four principal phases cover about a day either side of the event.
  const nearest = Math.round(angle / 90);
  const exact = Math.abs(angle - nearest * 90) < 9;
  const name = exact ? phases[(nearest % 4) * 2] : phases[Math.floor(angle / 90) * 2 + 1];
  return { angle, name, lit: (1 - Math.cos((angle * Math.PI) / 180)) / 2 };
}

const wanderers = [
  ['Moon', '달'],
  ['Venus', '금성'],
  ['Mars', '화성'],
  ['Jupiter', '목성'],
  ['Saturn', '토성'],
  ['Mercury', '수성'],
];
/** Moon and naked-eye planets above Seoul's horizon as local [east, up, south]. */
export function wanderersOver(ms) {
  const date = new Date(ms);
  return wanderers.flatMap(([id, label]) => {
    const { ra, dec } = Equator(Body[id], date, seoul, true, true);
    const { altitude, azimuth } = Horizon(date, seoul, ra, dec, 'normal');
    if (altitude < 2) return [];
    const up = (altitude * Math.PI) / 180,
      az = (azimuth * Math.PI) / 180;
    return [{ id, label, altitude, azimuth, at: [Math.cos(up) * Math.sin(az), Math.sin(up), -Math.cos(up) * Math.cos(az)] }];
  });
}

/** The equator's axes (RA 0h, the pole, RA 18h) as local [east, up, south] over Seoul. */
export function skyFrame(ms) {
  const date = new Date(ms);
  return [[0, 0], [0, 90], [18, 0]].map(([ra, dec]) => {
    const { altitude, azimuth } = Horizon(date, seoul, ra, dec, null);
    const up = (altitude * Math.PI) / 180,
      az = (azimuth * Math.PI) / 180;
    return [Math.cos(up) * Math.sin(az), Math.sin(up), -Math.cos(up) * Math.cos(az)];
  });
}

/** Minutes light needed to cross from Earth to a planet on that date. */
export const lightMinutes = (id, ms) => (GeoVector(Body[id], new Date(ms), true).Length() * 499.0048) / 60;

/** Days lived and distance carried around the sun by Earth. */
export function lifetime(birth, now = Date.now()) {
  const days = Math.max(0, Math.floor((now + 9 * 3600000) / DAY) - Math.floor((birth + 9 * 3600000) / DAY));
  return { days, laps: days / 365.256, km: days * DAY / 1000 * 29.78 };
}

const KM_PER_LIGHT_MINUTE = 299792.458 * 60;
const korea = (ms) => new Date(ms + 9 * HOUR);
export const dateText = (ms) => korea(ms).getUTCFullYear() + '년 ' + (korea(ms).getUTCMonth() + 1) + '월 ' + korea(ms).getUTCDate() + '일';
const weekday = (ms) => '일월화수목금토'[korea(ms).getUTCDay()] + '요일';
const lightYears = (n) => '약 ' + n.toFixed(1) + '광년';
const compass = (azimuth) => ['북', '북동', '동', '남동', '남', '남서', '서', '북서'][Math.round(azimuth / 45) % 8];

/** How far the light of that day has come, for the readout beside the track. */
export function lightReach({ age, life }) {
  if (age >= 0.1) return lightYears(age);
  return life.days ? '빛으로 ' + life.days + '일 거리' : '지구 근처';
}

/** Where the light of that day is now, relative to the chosen star. */
export function whereabouts(star) {
  const gap = Math.round(Math.abs(star.ageThen));
  if (Math.abs(star.ageThen) < 0.2) return '그날의 빛이 바로 지금 이 별에 닿고 있습니다.';
  if (gap < 1) return star.ageThen > 0 ? '그날의 빛은 얼마 전 이 별을 지났습니다.' : '그날의 빛은 머지않아 이 별에 닿습니다.';
  return star.ageThen > 0 ? '그날의 빛은 약 ' + gap + '년 전에 이 별을 지났습니다.' : '그날의 빛은 약 ' + gap + '년 뒤 이 별에 닿습니다.';
}

/** Everything the trip and its cards say about one birthday. `ms` is 9 pm that day. */
export function dayFacts(ms, now = Date.now()) {
  const birth = Math.min(ms, now);
  return {
    ms,
    now,
    birth,
    star: birthStar(birth, now),
    phase: moonOn(ms),
    life: lifetime(birth, now),
    age: (now - birth) / YEAR,
    nightSky: wanderersOver(ms),
    minutes: { jupiter: lightMinutes('Jupiter', ms), saturn: lightMinutes('Saturn', ms) },
  };
}

const duration = (minutes) => {
  const whole = Math.round(minutes),
    hours = Math.floor(whole / 60);
  return (hours ? hours + '시간 ' : '') + (whole % 60 || !hours ? (whole % 60) + '분' : '');
};

function moonCard({ ms, phase, life, nightSky }) {
  const up = nightSky.find((s) => s.id === 'Moon');
  const line = {
    삭: '달이 태양 쪽에 있어 보이지 않던 날입니다.',
    보름달: '달이 둥글게 찬 날 태어났습니다.',
  }[phase.name] ?? (phase.angle < 180 ? '보름을 향해 차오르던 달입니다.' : '보름을 지나 기울던 달입니다.');
  return {
    id: 'moon', name: '그날의 달', title: phase.name === '삭' ? '보이지 않는 달' : phase.name, line,
    facts: [
      ['밝은 면', Math.round(phase.lit * 100) + '%'],
      ['밤 9시 서울', up ? compass(up.azimuth) + '쪽 ' + Math.round(up.altitude) + '°' : '지평선 아래'],
      life.days ? ['태어난 지', life.days.toLocaleString('ko-KR') + '일'] : ['태어난 날', '오늘'],
    ],
    rare: { 삭: '삭에 태어남', 보름달: '보름에 태어남' }[phase.name],
  };
}

function starCard(day) {
  const { star, birth, now } = day,
    year = korea(birth + star.distance * YEAR).getUTCFullYear();
  return {
    id: 'star', name: star.ageThen > -3 ? '나이만큼 먼 별' : '가장 가까운 별', title: star.constellation, sub: star.name, quiet: /\d/.test(star.name), line: whereabouts(star),
    facts: [
      ['별까지', lightYears(star.distance)],
      ['그날의 빛은 지금', lightReach(day)],
      ['별에 닿는 해', year + '년'],
    ],
    rare: year === korea(now).getUTCFullYear() ? '올해 빛이 닿는 별' : undefined,
  };
}

function skyCard({ ms, now, nightSky }) {
  const planets = nightSky.filter((s) => s.id !== 'Moon'),
    moon = nightSky.find((s) => s.id === 'Moon');
  const place = (s) => compass(s.azimuth) + ' ' + Math.round(s.altitude) + '°';
  const facts = planets.map((s) => [s.label, place(s)]);
  if (facts.length < 4) facts.push(['달', moon ? place(moon) : '지평선 아래']);
  if (facts.length < 3) facts.push([planets.length ? '다른 행성' : '맨눈 행성', '지평선 아래']);
  const line = !planets.length ? '맨눈으로 볼 행성은 모두 지평선 아래에 있었습니다.'
    : ms > now ? '맑으면 오늘 밤 9시 서울에서 볼 수 있습니다.' : '맑았다면 그날 밤 9시 서울에서 보였습니다.';
  return { id: 'sky', name: '그날 밤의 행성', title: planets.length ? planets.map((s) => s.label).join(' · ') : moon ? '달만 뜬 밤' : '별만 뜬 밤', line, facts };
}

function giantCard({ ms, now, birth, minutes }) {
  // The nights take turns, so friends born a day apart hold different planets.
  const id = Math.floor(ms / DAY) % 2 ? 'saturn' : 'jupiter',
    label = { jupiter: '목성', saturn: '토성' }[id];
  const there = now - birth >= minutes[id] * 60000;
  return {
    id: 'giant', planet: id, name: label + '까지 간 빛', title: label + '까지 ' + duration(minutes[id]),
    line: '그날 지구를 떠난 빛이 ' + label + '에 닿기까지 ' + (there ? '걸린' : '걸리는') + ' 시간입니다.',
    facts: [
      ['목성까지', duration(minutes.jupiter)],
      ['토성까지', duration(minutes.saturn)],
      ['그날 ' + label + '까지', ((minutes[id] * KM_PER_LIGHT_MINUTE) / 1e8).toFixed(1) + '억 km'],
    ],
  };
}

function nextCard(day) {
  const { next } = day.star;
  if (!next)
    return {
      id: 'next', name: '다음에 닿을 별', title: '이름 없는 별들로', line: '이 앱이 아는 별을 모두 지나 더 먼 곳으로 가고 있습니다.',
      facts: [['그날의 빛은 지금', lightReach(day)]],
    };
  return {
    id: 'next', name: '다음에 닿을 별', title: next.year + '년', sub: next.name + ' · ' + next.constellation,
    line: '그날의 빛이 다음 별에 닿는 해입니다.',
    facts: [
      ['별까지', lightYears(next.distance)],
      ['그날의 빛은 지금', lightReach(day)],
      ['그때 나이', '만 ' + Math.floor(next.distance) + '살'],
    ],
    rare: next.year === korea(day.now).getUTCFullYear() ? '올해 빛이 닿는 별' : undefined,
  };
}

/** The five cards of one birthday: a different fact on each, all of them computed. */
export function birthCards(day) {
  const leap = dateText(day.ms).endsWith(' 2월 29일') ? '윤일에 태어남' : undefined;
  const date = dateText(day.ms) + ' ' + weekday(day.ms);
  return [moonCard, starCard, skyCard, giantCard, nextCard].map((make) => {
    const card = make(day);
    return { ...card, date, rare: card.rare ?? leap };
  });
}

/** A new array in random order. */
export function shuffle(list, chance = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(chance() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
