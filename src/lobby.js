// The first thing a visitor sees: the trips worth starting with, gathered from
// the planets they belong to. Each opens straight away and closes back here.
import { journal } from './journal.js';
import { BODIES } from './bodies.js';
import { ahead } from './ahead.js';

/** `at` is the place a trip belongs to; `with` is passed on to the trip. */
export const highlights = [
  { at: 'mars', type: 'land', with: { unit: 'rover' }, title: '화성에서 로버 몰기', note: '바위를 찾아 레이저로 분석', art: 'mars', big: true },
  { at: 'system', type: 'birthday', title: '내 생일 카드 뽑기', note: '그날의 우주가 담긴 다섯 장', art: 'birthday', big: true },
  { at: 'moon', type: 'land', title: '달에 착륙하기', note: '내려서 걷고 뛰기', art: 'moon' },
  { at: 'earth', type: 'eva', title: '우주 유영', note: '우주정거장 밖으로', art: 'eva' },
  { at: 'system', type: 'hole', title: '블랙홀 접근', note: '휘어진 빛 속으로', art: 'hole' },
  { at: 'saturn', type: 'rings', title: '토성 고리 비행', note: '얼음 사이를 누비기', art: 'rings' },
];

/** A trip for whoever cannot choose: one not seen yet, while there is any. */
export function surprise(trips, seen, last, random = Math.random) {
  const rest = trips.filter((t) => t !== last), fresh = rest.filter((t) => !seen(t));
  const pool = fresh.length ? fresh : rest;
  return pool[Math.floor(random() * pool.length)];
}

const key = ({ at, type }) => 'trip/' + at + '/' + type;

export function createLobby(root, trips, onOpen) {
  const section = root.querySelector('.lobby'), shelf = section.querySelector('.posters');
  const cards = highlights.map((h) => {
    const b = document.createElement('button');
    b.className = 'poster' + (h.big ? ' big' : '');
    b.setAttribute('aria-haspopup', 'dialog');
    b.innerHTML = '<img alt="" draggable="false"><span><strong></strong><small></small></span>';
    // The globe's own maps go first.
    b.querySelector('img').fetchPriority = 'low';
    b.querySelector('img').src = './media/poster/' + h.art + '.webp';
    b.querySelector('strong').textContent = h.title;
    b.querySelector('small').textContent = h.note;
    b.onclick = () => onOpen(h);
    // Reaching for a card is reason enough to start fetching.
    for (const sign of ['pointerenter', 'pointerdown', 'focus']) b.addEventListener(sign, (e) => (sign !== 'pointerenter' || e.pointerType === 'mouse') && ahead(h));
    shelf.append(b);
    return b;
  });
  let last;
  section.querySelector('.surprise').onclick = () => onOpen((last = surprise(trips, (t) => journal.has(key(t)), last)));
  return {
    refresh() {
      highlights.forEach((h, i) => cards[i].classList.toggle('seen', journal.has(key(h))));
      section.querySelector('.been').textContent = trips.filter((t) => journal.has(key(t))).length + ' / ' + trips.length;
    },
  };
}

/** The Korean name of a place, as its trips are titled. */
export const placeName = (id) => BODIES.find((b) => b.id === id)?.label ?? '태양계 전체';
