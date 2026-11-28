// 지도 칸 (home.html #map): 지하철 노선도 그림 위에 그룹 멤버들의 집 가는 길
// - 그림 파일: img/subway-map.png (또는 .jpg / .svg) — 서울교통공사 노선도 원본을 넣으면 됨
//   ※ 저작권은 서울교통공사에 있음. 시연·발표용으로 출처를 밝혀 쓰고, 정식 출시 전에는 사용 허락을 받아야 함
// - Leaflet을 '그림 확대·이동 도구'로 씀 (두 손가락 확대, 끌어서 이동, 두 번 눌러 확대)
// - 지금 보는 그룹(메인 칸과 같은 그룹)의 멤버 모두를 사람마다 다른 색으로:
//   출발역 → 도착역 경로(실제 선로를 따라) + 도착역 이름표 + 지금 위치 동그라미
// - 동그라미는 막차 경로의 예상 시각에 맞춰 선로를 따라 움직임 (내 것은 사진 + 지금 상태 글)
//   예) 강남 19:15 출발 → 교대 19:17 도착이면 19:16에는 두 역 한가운데
// - 아래 목록: 이름(같은 색) + 출발 → 도착, [이동하기] → 그 사람 경로 전체가 보이게
//   역 위치표: img/subway-map-stations.json, 선로 모양: img/subway-map-paths.json
//   시연: 주소에 ?now=23:30 을 붙이면 그 시각부터 시계가 흐름 (home.html?now=23:30#map)
// - [📍 내 위치]: 폰 GPS(앱) 또는 브라우저 위치 → 가장 가까운 역과 가까운 출구(카카오)를 노선도에서 보여 줌

const MAP_FILES = ['img/subway-map.png', 'img/subway-map.jpg', 'img/subway-map.svg'];   // 이 순서로 찾음
const MAP_CREDIT = '출처: 서울교통공사';
const STATIONS_FILE = 'img/subway-map-stations.json';
const PATHS_FILE = 'img/subway-map-paths.json';
const FOCUS_ZOOM_UP = 3;    // 이동할 때 '전체 보기'보다 최대 이만큼 더 확대
const ME_REFRESH_MS = 5000; // 위치 다시 계산
// 사람마다 다른 색 (노선 색과 헷갈리지 않게 진하고 또렷한 색)
const PERSON_COLORS = ['#2F5BD0', '#E8590C', '#0CA678', '#AE3EC9', '#E03131', '#1098AD', '#F08C00', '#5F3DC4'];

let map = null;
let mapHeight = 0;          // 그림 높이 (그림 y → 지도 좌표로 바꿀 때 씀)
let fitZoom = 0;            // 그림 전체가 들어오는 확대 단계
let stationPos = null;      // 역 이름 → [x, y] (역 이름 글자 위치)
let trackData = { paths: {}, dots: {} };   // 실제 선로 모양
let routeLayer = null;      // 멤버 경로·이름표 묶음 (다시 그릴 때 통째로 지움)
const personMarkers = {};   // 멤버 id → 움직이는 동그라미
let fittedCode = null;      // 경로가 다 보이게 화면을 맞춘 그룹 (같은 그룹이면 옮긴 화면 유지)
let groupMembers = [];      // 지금 그룹 멤버 (나 먼저)
let groupCode = null;
let myId = null;
const colorById = {};       // 멤버 id → 색

// 시연용 시계: ?now=HH:MM 이면 그 시각부터 흐름
const demoNow = new URLSearchParams(location.search).get('now');
const clockOffset = /^\d{2}:\d{2}$/.test(demoNow || '') ? toDate(demoNow, Date.now()).getTime() - Date.now() : 0;
const mapClock = () => Date.now() + clockOffset;

// home.html의 showTab()이 지도 칸을 열 때 부름
function showMapTab() {
  if (!window.L) {   // 확대·이동 도구(Leaflet)를 못 받아 옴 (인터넷 안 됨)
    showMapMessage('노선도를 불러오지 못했어요', '인터넷 연결을 확인해 주세요');
    return;
  }
  if (!map) loadMapImage(0);
  else setTimeout(() => map.invalidateSize(), 0);   // 숨겨져 있던 칸이 보이면 크기 다시 재기
  drawPeople();
}

// 그림 파일을 순서대로 찾아서, 있는 걸로 노선도를 띄움
function loadMapImage(i) {
  if (i >= MAP_FILES.length) {
    showMapMessage('노선도 파일을 넣어 주세요', 'frontend/t2-flow/img/subway-map.png 에 노선도 그림을 넣으면 여기에 보여요');
    return;
  }
  const img = new Image();
  img.onload = () => showMapImage(MAP_FILES[i], img.naturalWidth || 2000, img.naturalHeight || 2000);
  img.onerror = () => loadMapImage(i + 1);
  img.src = MAP_FILES[i];
}

function showMapImage(src, width, height) {
  $('map').textContent = '';
  // 그림 좌표(픽셀)를 그대로 쓰는 평면 지도. 그림 전체 = [[0, 0], [높이, 너비]]
  map = L.map('map', {
    crs: L.CRS.Simple, attributionControl: true, zoomSnap: 0.25, zoomDelta: 0.5,
    minZoom: -8, maxZoom: 4,   // 큰 그림을 화면에 맞추려면 0보다 작게 줄일 수 있어야 함 (아래에서 다시 정함)
    wheelPxPerZoomLevel: 120, maxBoundsViscosity: 0.8,
  });
  const bounds = [[0, 0], [height, width]];
  mapHeight = height;
  L.imageOverlay(src, bounds).addTo(map);
  map.attributionControl.setPrefix(false).addAttribution(MAP_CREDIT);
  map.setMaxBounds(L.latLngBounds(bounds).pad(0.1));

  // 처음엔 서울 시내 쪽(그림 가운데) → 그룹 경로를 그리면 경로가 다 보이게 다시 맞춤
  setTimeout(() => {
    map.invalidateSize();
    map.fitBounds(bounds);
    const whole = map.getZoom();
    fitZoom = whole;
    map.setMinZoom(whole - 0.5);              // 그림 전체보다 너무 작게는 못 줄임
    map.setMaxZoom(whole + 4);                // 글씨가 깨지지 않을 만큼까지 확대
    map.setView([height / 2, width / 2], whole + 1);
    drawRoutes();
    drawPositions();
  }, 0);
}

function showMapMessage(title, desc) {
  const box = $('map');
  box.innerHTML = '';
  box.classList.add('map-message');
  const b = document.createElement('p');
  b.className = 'empty-title';
  b.textContent = title;
  const s = document.createElement('p');
  s.className = 'empty-desc';
  s.textContent = desc;
  box.append(b, s);
}

// ----- 역 위치표 + 선로 모양 읽기 -----
async function loadStationPos() {
  if (stationPos) return stationPos;
  try {
    const data = await fetch(STATIONS_FILE).then(r => r.json());
    stationPos = data.stations || {};
  } catch (e) { stationPos = {}; }
  // 실제 선로 모양 (노선도 그림의 선을 따라간 점들) — 없으면 역끼리 직선으로
  try { trackData = await fetch(PATHS_FILE).then(r => r.json()); } catch (e) { trackData = { paths: {}, dots: {} }; }
  return stationPos;
}

// 역 이름으로 글자 위치 찾기 ('왕십리' ↔ '왕십리(성동구청)'처럼 괄호가 달라도 찾음)
function findStation(name) {
  if (!stationPos || !name) return null;
  if (stationPos[name]) return { name, at: stationPos[name] };
  const base = n => n.replace(/\(.*?\)/g, '').trim();
  const key = Object.keys(stationPos).find(k => base(k) === base(name));
  return key ? { name: key, at: stationPos[key] } : null;
}

// 그 노선 위 역 자리 (선로 위 점). 없으면 역 이름 위치
function stationPoint(line, name) {
  return trackData.dots[line + '|' + name] || (findStation(name) || {}).at || null;
}

// 노선 위 A → B 선로 점들 (A 쪽부터). 선로를 못 찾았으면 두 역을 잇는 직선
function edgePath(line, a, b) {
  const fwd = trackData.paths[line + '|' + a + '|' + b];
  if (fwd) return fwd;
  const back = trackData.paths[line + '|' + b + '|' + a];
  if (back) return back.slice().reverse();
  const pa = stationPoint(line, a), pb = stationPoint(line, b);
  return pa && pb ? [pa, pb] : null;
}

// 점들을 이은 선에서 비율(0~1)만큼 간 지점
function pointAlong(pts, f) {
  const r = Math.min(1, Math.max(0, f));
  let total = 0;
  const lens = [];
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); lens.push(d); total += d; }
  if (!total) return pts[0];
  let goal = total * r;
  for (let i = 0; i < lens.length; i++) {
    if (goal <= lens[i]) { const k = lens[i] ? goal / lens[i] : 0; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k]; }
    goal -= lens[i];
  }
  return pts[pts.length - 1];
}

const stopsOf = s => (s.stops && s.stops.length >= 2 ? s.stops : [s.from, s.to]);
const toLatLng = at => [mapHeight - at[1], at[0]];   // 그림 [x, y] → 지도 좌표 (그림 y는 위에서부터, 지도는 아래에서부터)
const plain = name => name.replace(/\(.*?\)/g, '');

// 한 사람의 경로를 구간(노선)마다 선로 점들로: [[[x,y],...], ...]
function routeParts(m) {
  const segs = (m && m.selectedRoute && m.selectedRoute.segments) || [];
  return segs.map(s => {
    const stops = stopsOf(s);
    const pts = [];
    for (let i = 0; i + 1 < stops.length; i++) {
      const p = edgePath(s.line, stops[i], stops[i + 1]);
      if (p) pts.push(...(pts.length ? p.slice(1) : p));
    }
    return pts;
  }).filter(p => p.length >= 2);
}

// ----- 아래 목록 (나와 팀원) -----
async function drawPeople() {
  const list = $('map-people');
  list.innerHTML = '';
  if (!mainCode) {
    groupMembers = [];
    drawRoutes();
    drawPositions();
    list.appendChild(peopleNote('그룹에 들어가면 나와 팀원의 길이 여기에 보여요'));
    return;
  }
  let room = mainRoom;
  if (!room || room.code !== mainCode) {
    try { room = await api('/api/rooms/' + encodeURIComponent(mainCode)); } catch (e) { return; }
  }
  await loadStationPos();
  const saved = mainRooms.find(r => r.code === mainCode) || {};
  myId = saved.memberId;
  // 색은 들어온 순서대로 고정 (목록 순서가 바뀌어도 색은 그대로)
  room.members.forEach((m, i) => { colorById[m.id] = PERSON_COLORS[i % PERSON_COLORS.length]; });
  // 목록: 나를 맨 위로, 나머지는 메인 칸과 같은 순서
  groupMembers = [...room.members].sort((a, b) => (b.id === myId) - (a.id === myId));
  groupCode = room.code;
  list.innerHTML = '';
  groupMembers.forEach(m => list.appendChild(personRow(m, m.id === myId)));
  drawRoutes();
  drawPositions();
}

function personRow(m, isMe) {
  const li = document.createElement('li');
  li.className = 'map-person-row' + (isMe ? ' me' : '');
  li.style.setProperty('--person', colorById[m.id]);
  const dot = document.createElement('span');
  dot.className = 'map-person-dot';
  const photo = isMe && loadProfile().photo;
  if (photo) { const img = document.createElement('img'); img.src = photo; img.alt = ''; dot.appendChild(img); }
  else dot.textContent = Array.from(m.nickname)[0] || '?';
  const text = document.createElement('div');
  const b = document.createElement('b');
  b.textContent = m.nickname + (isMe ? ' (나)' : '');
  const small = document.createElement('small');
  small.textContent = plain(m.departure) + ' → ' + plain(m.arrival) + (m.lastTrain ? ' · ' + m.lastTrain + ' 출발' : '');
  text.append(b, small);
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'chip map-go';
  go.textContent = '이동하기';
  go.addEventListener('click', () => showPersonRoute(m));
  if (!m.selectedRoute) { go.disabled = true; go.title = '경로가 없어요'; }
  li.append(dot, text, go);
  return li;
}

// [이동하기]: 그 사람 경로 전체가 한눈에 보이게 (경로가 없으면 그 사람 위치로)
function showPersonRoute(m) {
  if (!map) return;
  const pts = routeParts(m).flat().map(toLatLng);
  if (pts.length >= 2) map.flyToBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: fitZoom + FOCUS_ZOOM_UP, duration: 0.6 });
  else if (personMarkers[m.id]) map.flyTo(personMarkers[m.id].getLatLng(), fitZoom + FOCUS_ZOOM_UP, { duration: 0.6 });
  $('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function peopleNote(text) {
  const li = document.createElement('li');
  li.className = 'map-people-note';
  li.textContent = text;
  return li;
}

// ----- 멤버마다 경로 + 출발·도착 표시 -----
function drawRoutes() {
  if (!map || !mapHeight) return;
  if (routeLayer) routeLayer.remove();
  routeLayer = L.layerGroup().addTo(map);
  const all = [];
  const starts = {};
  // 나를 맨 마지막에 그려서 맨 위에 보이게
  const order = [...groupMembers].sort((a, b) => (a.id === myId) - (b.id === myId));
  order.forEach(m => {
    const parts = routeParts(m);
    if (!parts.length) return;
    const color = colorById[m.id];
    const isMe = m.id === myId;
    const latlngs = parts.map(p => p.map(toLatLng));
    // 흰 테두리 + 사람 색 선 (노선도 위에서도 또렷하게)
    L.polyline(latlngs, { color: '#FFFFFF', weight: isMe ? 13 : 11, opacity: 0.95, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(routeLayer);
    L.polyline(latlngs, { color, weight: isMe ? 8 : 6, opacity: 0.95, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(routeLayer);
    latlngs.forEach(p => all.push(...p));
    // 도착역 이름표 (사람 색)
    const last = parts[parts.length - 1];
    L.marker(toLatLng(last[last.length - 1]), {
      icon: L.divIcon({ className: '', html: tagIcon(m.nickname + ' · ' + plain(m.arrival), color, 'end'), iconSize: [0, 0] }),
      interactive: false, zIndexOffset: isMe ? 600 : 500,
    }).addTo(routeLayer);
    const first = parts[0][0];
    starts[first.join(',')] = { at: first, name: plain(m.departure) };
  });
  // 출발역 표시 (같은 역이면 하나만)
  Object.values(starts).forEach(st => {
    L.marker(toLatLng(st.at), {
      icon: L.divIcon({ className: '', html: tagIcon('출발 · ' + st.name, '#1F2A44', 'start'), iconSize: [0, 0] }),
      interactive: false, zIndexOffset: 400,
    }).addTo(routeLayer);
  });
  // 처음 보는 그룹이면 모든 사람 경로가 보이게
  if (all.length && fittedCode !== groupCode) {
    map.fitBounds(L.latLngBounds(all), { padding: [40, 40], maxZoom: fitZoom + FOCUS_ZOOM_UP });
    fittedCode = groupCode;
  }
}

// 핀 + 이름표 (출발: 왼쪽에 글자 / 도착: 오른쪽에 글자)
function tagIcon(text, color, kind) {
  const el = document.createElement('div');
  el.className = 'map-tag ' + kind;
  const pin = document.createElement('span');
  pin.className = 'map-tag-pin';
  pin.style.background = color;
  const label = document.createElement('span');
  label.className = 'map-tag-text';
  label.style.background = color;
  label.textContent = text;
  el.append(pin, label);
  return el;
}

// ----- 멤버마다 지금 위치 (예상 시각에 맞춰 선로를 따라 움직임) -----
// 결과: {at: [x, y], text}
function whereIs(m, now) {
  const segs = (m && m.selectedRoute && m.selectedRoute.segments) || [];
  if (!segs.length) return null;
  const t = hhmm => toDate(hhmm, now).getTime();
  const MIN = 60000;
  const first = segs[0];
  const start = stationPoint(first.line, stopsOf(first)[0]);
  if (!start) return null;
  if (now < t(first.depart)) {
    const left = Math.ceil((t(first.depart) - now) / MIN);
    return { at: start, text: plain(first.from) + '역 · ' + first.depart + ' 출발' + (left <= 60 ? ' (' + left + '분 뒤)' : '') };
  }
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const stops = stopsOf(s);
    const dep = t(s.depart), arr = t(s.arrive);
    if (now < dep) return { at: stationPoint(s.line, stops[0]) || start, text: plain(s.from) + ' 환승 · ' + s.depart + ' ' + s.line };
    if (now < arr) {
      // 타는 시간을 역 사이마다 똑같이 나누고, 지금 지나는 역 사이 선로를 따라 그만큼 간 자리
      const k = (now - dep) / (arr - dep) * (stops.length - 1);
      const i0 = Math.min(stops.length - 2, Math.floor(k));
      const path = edgePath(s.line, stops[i0], stops[i0 + 1]);
      const left = Math.ceil((arr - now) / MIN);
      return { at: path ? pointAlong(path, k - i0) : start, text: s.line + ' · ' + plain(s.to) + '까지 ' + left + '분' };
    }
  }
  const last = segs[segs.length - 1];
  const end = stationPoint(last.line, stopsOf(last).slice(-1)[0]);
  return end ? { at: end, text: plain(last.to) + ' 도착 (' + last.arrive + ')' } : null;
}

function drawPositions() {
  if (!map || !mapHeight) return;
  const now = mapClock();
  const alive = new Set();
  groupMembers.forEach(m => {
    const where = whereIs(m, now);
    if (!where) return;
    alive.add(m.id);
    const isMe = m.id === myId;
    const latlng = toLatLng(where.at);
    let mk = personMarkers[m.id];
    if (!mk) {
      mk = L.marker(latlng, {
        icon: L.divIcon({ className: '', html: personIcon(m, isMe), iconSize: [0, 0] }),
        zIndexOffset: isMe ? 1000 : 800, interactive: false,
      }).addTo(map);
      personMarkers[m.id] = mk;
    } else {
      mk.setLatLng(latlng);
    }
    const label = mk.getElement() && mk.getElement().querySelector('.map-me-text');
    if (label) label.textContent = isMe ? where.text : '';
  });
  // 그룹이 바뀌었거나 빠진 사람 동그라미 지우기
  Object.keys(personMarkers).forEach(id => { if (!alive.has(id)) { personMarkers[id].remove(); delete personMarkers[id]; } });
}

// 사람 동그라미 (사람 색, 나는 사진이 있으면 사진)
function personIcon(m, isMe) {
  const el = document.createElement('div');
  el.className = 'map-me' + (isMe ? ' is-me' : '');
  const face = document.createElement('div');
  face.className = 'map-me-face';
  face.style.setProperty('--person', colorById[m.id]);
  const photo = isMe && loadProfile().photo;
  if (photo) { const img = document.createElement('img'); img.src = photo; img.alt = ''; face.appendChild(img); }
  else face.textContent = Array.from(m.nickname)[0] || '?';
  const text = document.createElement('span');
  text.className = 'map-me-text';
  el.append(face, text);
  return el;
}

setInterval(() => { if (!$('panel-map').hidden) drawPositions(); }, ME_REFRESH_MS);
