'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const money = n => '$' + Number(n).toLocaleString('en-US');
const KEY = 'apartment-map-draft';
const FIELDS = ['name', 'address', 'area', 'phone', 'manager', 'link', 'priceDate', 'priceNote', 'notes', 'laundry'];
let published = [], list = [], selected = null, editing = false, target = null, spot = null, undo = null, timer;

const map = L.map('map').setView([39.845, -105.085], 12);
const tiles = m => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(m);
tiles(map);
const pins = L.layerGroup().addTo(map);
let picker, pickPin;

// Other complexes nearby that are not on the list, drawn as purple outlines.
let unlisted = [];
const others = L.layerGroup().addTo(map);
const key = s => s.toLowerCase().replace(/\b(the|apartments?|at)\b|[^a-z0-9]/g, '');
function popup(o, at) {
  const d = document.createElement('div');
  d.innerHTML = `<h2>${esc(o.name)}</h2><p>${esc(o.address)}</p><p>${esc(o.note || 'Not on the list. Rent and laundry have not been checked.')}</p>
<p><a href="https://www.google.com/search?q=${encodeURIComponent(o.name + ' apartments ' + o.address + ' 2 bedroom rent')}" target="_blank" rel="noopener">Look up rent</a></p><button type="button">Add to list</button>`;
  d.lastElementChild.onclick = () => { map.closePopup(); openForm(null, {name: o.name, address: o.address, low: o.low, laundry: o.laundry, lat: at.lat, lng: at.lng}); };
  return d;
}
function drawOthers() {
  others.clearLayers();
  if (!$('others').checked) return;
  const have = new Set(list.map(a => key(a.name)));
  for (const o of unlisted) {
    if (have.has(key(o.name))) continue;
    const style = {color: '#7b1fa2', weight: 2.5, dashArray: map.getZoom() < 14 ? null : '6 4', fillColor: '#7b1fa2', fillOpacity: .15};
    const shape = o.outline ? L.polygon(o.outline, style) : L.circle(o.point, {...style, radius: 110});
    const at = o.outline ? L.latLngBounds(o.outline).getCenter() : L.latLng(o.point);
    shape.bindTooltip(esc(o.name), {sticky: true}).bindPopup(() => popup(o, at)).addTo(others);
  }
}

// Edits stay in this browser until apartments.json is updated on GitHub.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function save() {
  try { same(list, published) ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, JSON.stringify({base: published, list})); } catch {}
  render();
}
function priceText(a) {
  if (!a.low && !a.high) return 'Price not listed';
  if (a.low && a.high && a.low !== a.high) return money(a.low) + ' to ' + money(a.high);
  return a.low ? 'From ' + money(a.low) : 'Up to ' + money(a.high);
}
const safe = u => /^https?:\/\//i.test(u || '') ? u : '';

function visible() {
  const q = $('q').value.trim().toLowerCase(), area = $('area').value, max = +$('max').value, s = $('sort').value;
  return list.filter(a => (!q || [a.name, a.address, a.manager, a.notes].join(' ').toLowerCase().includes(q))
    && (!area || a.area === area) && (!max || ((a.low || a.high) && (a.low || a.high) <= max)))
    .sort((a, b) => s === 'low' ? (a.low || a.high || 1e9) - (b.low || b.high || 1e9)
      : s === 'area' ? (a.area || '').localeCompare(b.area || '') || a.name.localeCompare(b.name) : a.name.localeCompare(b.name));
}
function render() {
  const areas = [...new Set(list.map(a => a.area).filter(Boolean))], keep = $('area').value;
  $('area').innerHTML = '<option value="">All areas</option>' + areas.map(x => `<option>${esc(x)}</option>`).join('');
  $('area').value = areas.includes(keep) ? keep : '';
  $('areas').innerHTML = areas.map(x => `<option value="${esc(x)}">`).join('');
  const show = visible();
  $('summary').textContent = `${show.length === list.length ? list.length : show.length + ' of ' + list.length} complexes with 2-bedroom rents`;
  $('list').innerHTML = show.map(a => {
    const i = list.indexOf(a), link = safe(a.link);
    return `<li class="apt${a === selected ? ' on' : ''}" data-i="${i}"><h2><button type="button">${esc(a.name)}</button></h2>
<p class="price">${priceText(a)} <small>2-bedroom${a.priceDate ? ', ' + esc(a.priceDate.toLowerCase() === 'undated' ? 'listing date unknown' : a.priceDate) : ''}</small></p>
${a.priceNote ? `<p class="mute">${esc(a.priceNote)}</p>` : ''}${a.notes ? `<p>${esc(a.notes)}</p>` : ''}
<p><b>${a.laundry === 'yes' ? 'In-unit laundry' : a.laundry === 'no' ? 'No in-unit laundry' : 'In-unit laundry not confirmed'}</b></p>
<p class="mute">${esc(a.address)}${a.manager ? '<br>Managed by ' + esc(a.manager) : ''}</p>
<div class="links">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">Listing</a>` : ''}
<a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a.name + ', ' + a.address)}" target="_blank" rel="noopener">Directions</a>
${a.phone ? `<a href="tel:${esc(a.phone.replace(/[^\d+]/g, ''))}">${esc(a.phone)}</a>` : ''}
${editing ? `<button type="button" class="quiet" data-do="edit">Edit</button><button type="button" class="quiet" data-do="remove">Remove</button>` : ''}</div></li>`;
  }).join('') || '<li>No apartments match. Try a higher price or another area.</li>';
  pins.clearLayers();
  // Where price labels would overlap, only the first keeps its label; the rest become dots until you zoom in.
  const taken = [];
  for (const a of selected && show.includes(selected) ? [selected, ...show.filter(x => x !== selected)] : show) {
    if (!Number.isFinite(a.lat) || !Number.isFinite(a.lng)) continue;
    const n = a.low || a.high, p = map.latLngToLayerPoint([a.lat, a.lng]);
    const dot = taken.some(t => Math.abs(t.x - p.x) < 64 && Math.abs(t.y - p.y) < 30);
    if (!dot) taken.push(p);
    L.marker([a.lat, a.lng], {title: a.name, alt: a.name, zIndexOffset: a === selected ? 1000 : 0, riseOnHover: true,
      icon: L.divIcon({className: 'pin' + (a === selected ? ' on' : ''), iconSize: [0, 0], html: dot ? '<i></i>' : `<b>${n ? money(n) : '?'}</b>`})})
      .on('click', () => { select(a); document.querySelector('.apt.on')?.scrollIntoView({block: 'nearest'}); }).addTo(pins);
  }
  drawOthers();
  $('add').hidden = !editing;
  $('edit').textContent = editing ? 'Done editing' : 'Edit list';
  $('edit').setAttribute('aria-pressed', editing);
  const dirty = !same(list, published);
  $('draft').hidden = !dirty;
  $('drafttext').textContent = 'You have changes that only you can see.';
}
function select(a, move) {
  selected = a; render();
  if (move && Number.isFinite(a.lat)) map.setView([a.lat, a.lng], Math.max(map.getZoom(), 15));
}
// Optional personal markers, read only from the link (#home=lat,lng,label;lat,lng,label). They are never saved or published.
let homes = [];
const homePins = L.layerGroup().addTo(map);
function readHome() {
  homes = []; homePins.clearLayers();
  let text = '';
  try { text = decodeURIComponent(location.hash); } catch {}
  if (!text.startsWith('#home=')) return;
  for (const part of text.slice(6).split(';').slice(0, 10)) {
    const m = part.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(.{1,80})$/);
    if (!m || Math.abs(m[1]) > 90 || Math.abs(m[2]) > 180) continue;
    homes.push([+m[1], +m[2]]);
    L.marker([+m[1], +m[2]], {zIndexOffset: 2000, alt: m[3], title: m[3],
      icon: L.divIcon({className: 'home', iconSize: [0, 0], html: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 11.5h3V21h5v-6h4v6h5v-9.5h3z"/></svg><b>${esc(m[3])}</b>`})}).addTo(homePins);
  }
}
addEventListener('hashchange', () => { readHome(); fit(); });
function fit() {
  const p = list.filter(a => Number.isFinite(a.lat)).map(a => [a.lat, a.lng]);
  p.push(...homes);
  map.invalidateSize(); if (p.length) map.fitBounds(p, {paddingTopLeft: [homes.length ? 85 : 45, 65], paddingBottomRight: [homes.length ? 85 : 45, homes.length ? 75 : 30], maxZoom: 15});
}
map.on('zoomend', () => { if (!map._popup?.isOpen()) render(); });
$('others').onchange = drawOthers;
for (const id of ['q', 'area', 'max', 'sort']) $(id).addEventListener('input', render);
$('edit').onclick = () => { editing = !editing; render(); };
$('add').onclick = () => openForm(null);
$('list').onclick = e => {
  const li = e.target.closest('.apt'); if (!li || e.target.closest('a')) return;
  const a = list[+li.dataset.i], act = e.target.dataset.do;
  if (act === 'edit') return openForm(a);
  if (act === 'remove') return remove(a);
  select(a, true);
};
function remove(a) {
  const before = list; undo = () => { list = before; save(); };
  list = list.filter(x => x !== a); if (selected === a) selected = null; save();
  $('toast').firstElementChild.textContent = a.name + ' removed'; $('toast').hidden = false;
  clearTimeout(timer); timer = setTimeout(() => $('toast').hidden = true, 8000);
}
$('toast').lastElementChild.onclick = () => { undo?.(); $('toast').hidden = true; };

function setSpot(lat, lng, zoom) {
  spot = {lat: +lat.toFixed(5), lng: +lng.toFixed(5)};
  if (pickPin) pickPin.setLatLng(spot);
  else pickPin = L.circleMarker(spot, {radius: 9, color: '#fff', weight: 3, fillColor: '#bf0a30', fillOpacity: 1}).addTo(picker);
  if (zoom) picker.setView(spot, zoom);
}
function openForm(a, start) {
  target = a; spot = null; $('err').textContent = '';
  $('ftitle').textContent = a ? 'Edit ' + a.name : 'Add an apartment';
  const v = a || start;
  for (const f of FIELDS) $('f-' + f).value = v?.[f] ?? '';
  $('f-low').value = v?.low ?? ''; $('f-high').value = a?.high ?? '';
  $('found').textContent = 'Or click the small map to place the pin.';
  $('form').showModal();
  if (!picker) { picker = L.map('pick').setView([39.845, -105.085], 11); tiles(picker); picker.on('click', e => setSpot(e.latlng.lat, e.latlng.lng)); }
  if (pickPin) { pickPin.remove(); pickPin = null; }
  picker.invalidateSize(); picker.setView([39.845, -105.085], 11);
  if (v && Number.isFinite(v.lat)) setSpot(v.lat, v.lng, 15);
}
async function find() {
  const q = $('f-address').value.trim(); if (!q) { $('found').textContent = 'Type an address first.'; return false; }
  $('find').disabled = true; $('found').textContent = 'Looking…';
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=' + encodeURIComponent(q));
    if (!r.ok) throw 0;
    const [m] = await r.json();
    if (!m) { $('found').textContent = 'Not found. Click the map to place the pin.'; return false; }
    setSpot(+m.lat, +m.lon, 16); $('found').textContent = 'Found. Click the map if the pin looks off.'; return true;
  } catch { $('found').textContent = 'Address search is unavailable. Click the map to place the pin.'; return false; }
  finally { $('find').disabled = false; }
}
$('find').onclick = find;
$('cancel').onclick = () => $('form').close();
$('form').firstElementChild.onsubmit = async e => {
  e.preventDefault();
  const num = id => $(id).value === '' ? null : Math.round(+$(id).value), low = num('f-low'), high = num('f-high');
  if (low && high && low > high) return $('err').textContent = 'The low price is higher than the high price.';
  if (!spot && !await find()) return $('err').textContent = 'Place the pin on the map, then save.';
  const a = {...(target || {})}; for (const f of FIELDS) a[f] = $('f-' + f).value.trim();
  if (a.link && !safe(a.link)) return $('err').textContent = 'The link must start with https://';
  Object.assign(a, spot, {low, high});
  list = target ? list.map(x => x === target ? a : x) : [...list, a];
  $('form').close(); selected = a; save(); select(a, true);
};

$('publish').onclick = () => {
  $('json').value = JSON.stringify(list, null, 2) + '\n'; $('copied').textContent = '';
  const owner = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : 'adamperski';
  const repo = location.hostname.endsWith('.github.io') && location.pathname.split('/')[1] || 'apartment-map';
  $('gh').href = `https://github.com/${owner}/${repo}/edit/main/apartments.json`;
  $('pub').showModal();
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('json').value); $('copied').textContent = 'Copied'; }
  catch { $('json').select(); $('copied').textContent = 'Press Ctrl+C or Cmd+C to copy'; }
};
$('pubclose').onclick = () => $('pub').close();
$('discard').onclick = () => { const before = list; list = published; selected = null; save();
  undo = () => { list = before; save(); }; $('toast').firstElementChild.textContent = 'Changes discarded'; $('toast').hidden = false;
  clearTimeout(timer); timer = setTimeout(() => $('toast').hidden = true, 8000); };

(async () => {
  try {
    const r = await fetch('apartments.json', {cache: 'no-store'}); if (!r.ok) throw 0;
    published = list = await r.json();
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (d && Array.isArray(d.list)) same(d.list, published) ? localStorage.removeItem(KEY) : list = d.list;
    } catch {}
    readHome(); render(); fit();
    try { unlisted = await (await fetch('unlisted.json', {cache: 'no-store'})).json(); drawOthers(); } catch {}
  } catch { $('summary').textContent = 'The list could not be loaded. Check that apartments.json is valid, then reload.'; }
})();
