// 펼친 일정 (메인 탭에서 사람 줄을 누르면 바로 보임, 카카오맵 길찾기처럼)
// 자리에서 일어나기 → ○○역으로 이동(도보) → [노선 동그라미] 탄 역 · 방면 · 빠른 환승 · N개 역(펼치면 역 목록) → 내린 역
// → 환승 도보 → … → 마지막 내린 역
// 왼쪽 세로줄: 걷는 곳은 회색, 타는 구간은 노선 색, 갈아타기는 점선. 이미 지난 단계는 흐리게 줄 긋기
// 요금·실시간 도착·승강장 번호는 아직 자료가 없어서 안 보여 줌

// 노선 공식 색 (모르는 노선은 회색)
const LINE_COLORS = {
  '1호선': '#0052A4', '2호선': '#00A84D', '3호선': '#EF7C1C', '4호선': '#00A5DE', '5호선': '#996CAC',
  '6호선': '#CD7C2F', '7호선': '#747F00', '8호선': '#E6186C', '9호선': '#BDB092',
  '경의중앙선': '#77C4A3', '수인분당선': '#F5A200', '신분당선': '#D4003B', '공항철도': '#0090D2',
  '경춘선': '#0C8E72', '경강선': '#0054A6', '서해선': '#8FC31F', '우이신설선': '#B0CE18', '신림선': '#6789CA',
  '김포골드라인': '#AD8605', '에버라인': '#56AD2D', '의정부경전철': '#FDA600',
  '인천1호선': '#7CA8D5', '인천2호선': '#ED8B00', 'GTX-A': '#9A6292',
};

// '수도권 4호선' → '4호선', '수인분당' → '수인분당선' 처럼 이름 맞춰서 색 찾기
function lineColor(line) {
  const name = (line || '').replace(/^수도권\s*/, '').replace(/\s+/g, '');
  return LINE_COLORS[name] || LINE_COLORS[name + '선'] || LINE_COLORS[name.replace(/^용인/, '')] || '#8A92A3';
}

// 동그라미 안 글자: '4호선' → '4', '인천1호선' → '인1', '수인분당선' → '수인'
function lineBadgeText(line) {
  const name = (line || '').replace(/^수도권\s*/, '');
  let m = /^(\d)호선/.exec(name);
  if (m) return m[1];
  m = /^인천(\d)호선/.exec(name);
  if (m) return '인' + m[1];
  return name.slice(0, 2);
}

// 'HH:MM' 두 개 사이 분 (자정 넘어가도 됨)
function minutesBetween(a, b) {
  const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  return (toMin(b) - toMin(a) + 1440) % 1440;
}

// '홍대입구' → '홍대입구역', '서울역' → '서울역' (역이 두 번 붙지 않게)
const withYeok = name => /역$/.test(name) ? name : name + '역';

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function lineBadge(line) {
  const text = lineBadgeText(line);
  const b = el('span', 'rd-badge' + (text.length > 1 ? ' two' : ''), text);
  b.style.setProperty('--c', lineColor(line));
  return b;
}

// 일정 목록 만들기. m = 서버가 준 멤버 결과 (wakeUpTime, prepMinutes, walkMinutes, selectedRoute …)
function routeSteps(m) {
  const segs = m.selectedRoute.segments;
  const now = Date.now();
  const ol = el('ol', 'rd-steps');

  // 한 줄 추가: kind = plain(회색 점) / ride(노선 동그라미) / off(내린 역) / walk(환승 도보)
  function add(kind, { mark, title, extra, sub, time, color }) {
    const li = el('li', 'rd-step rd-' + kind);
    if (color) li.style.setProperty('--c', color);
    if (time && toDate(time, now).getTime() <= now) li.classList.add('done');   // 이미 지난 단계
    li.appendChild(mark || el('span', 'rd-dot'));
    const body = el('div', 'rd-text');
    const head = el('div', 'rd-head');
    head.appendChild(el('b', '', title));
    if (extra) head.appendChild(el('span', 'rd-extra', extra));
    body.appendChild(head);
    (sub || []).forEach(node => body.appendChild(node));
    li.appendChild(body);
    if (time) li.appendChild(el('span', 'rd-time', time));
    ol.appendChild(li);
  }

  add('plain', { title: '자리에서 일어나기', time: m.wakeUpTime,
    sub: m.prepMinutes ? [el('small', '', '준비 ' + m.prepMinutes + '분')] : [] });
  add('plain', { title: withYeok(m.departure) + '으로 이동', time: addMinutes(m.wakeUpTime, m.prepMinutes),
    sub: [el('small', '', '도보 ' + m.walkMinutes + '분' + (m.distanceM ? ' (' + m.distanceM + 'm)' : ''))] });

  segs.forEach((s, i) => {
    const color = lineColor(s.line);
    const stops = s.stops && s.stops.length >= 2 ? s.stops : [s.from, s.to];

    if (i > 0) {   // 갈아타기: 앞 열차 내린 뒤 ~ 이 열차 출발 전 (걷기 + 기다리기)
      add('walk', { mark: el('span', 'rd-walker', '🚶'),
        title: '환승 도보 (' + minutesBetween(segs[i - 1].arrive, s.depart) + '분)' });
    }

    // 탄 역: 노선 동그라미 · 방면 · 빠른 환승 · N개 역 (누르면 지나는 역)
    const sub = [];
    const next = segs[i + 1];
    if (next && next.fastTransfer) {
      sub.push(el('small', '', '빠른 환승 ' + next.fastTransfer.car + '-' + next.fastTransfer.door));
    }
    const more = el('details', 'rd-stops');
    more.append(el('summary', '', (stops.length - 1) + '개 역 · ' + minutesBetween(s.depart, s.arrive) + '분'));
    const list = el('ul');
    stops.slice(1, -1).forEach(name => list.appendChild(el('li', '', name)));
    if (!list.children.length) list.appendChild(el('li', 'rd-none', '중간에 서는 역 없음'));
    more.appendChild(list);
    sub.push(more);
    add('ride', { mark: lineBadge(s.line), title: withYeok(s.from), extra: withYeok(stops[1]) + ' 방면',
      sub, time: s.depart, color });

    // 내린 역
    add('off', { title: withYeok(s.to), time: s.arrive, color,
      sub: i === segs.length - 1 ? [el('small', '', '도착')] : [] });
  });
  return ol;
}
