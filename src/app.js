/* Rift Counter – Renderer */
'use strict';

const CDN = 'https://ddragon.leagueoflegends.com/cdn';
const ROLES = [
  ['top', 'Top'], ['jungle', 'Jungle'], ['mid', 'Mid'], ['adc', 'ADC'], ['support', 'Support'],
];
const ROLE_NAME = Object.fromEntries(ROLES);
const LCU_POS = { top: 'top', jungle: 'jungle', middle: 'mid', bottom: 'adc', utility: 'support' };
const SUPPORT_QUEST_ITEMS = new Set(['Dream Maker', 'Celestial Opposition', "Zaz'Zak's Realmspike", 'Bloodsong', 'Solstice Sleigh', 'World Atlas']);

const S = {
  version: '',
  champs: {},     // id -> Data-Dragon-Champion
  byKey: {},      // numerischer Key -> id
  db: {},         // id -> kuratierte Daten
  itemIdByName: {},
  itemsDe: {},
  runes: [],
  spells: {},
  current: null,
  currentRole: null,
  matchEnemy: null,
  draft: null,
};

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const strip = (html) => String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/\n{2,}/g, '\n').trim();
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* egal */ } },
};

// ---------------------------------------------------------------------------
// Daten laden
// ---------------------------------------------------------------------------
async function loadData() {
  if (window.api && window.api.loadData) return window.api.loadData();
  // Fallback: direkt im Browser (z. B. zum Testen ohne Electron)
  const versions = await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json();
  const v = versions[0];
  const get = (loc, f) => fetch(`${CDN}/${v}/data/${loc}/${f}`).then((r) => r.json());
  const [champions, itemsDe, itemsEn, runes, summoners] = await Promise.all([
    get('de_DE', 'champion.json'), get('de_DE', 'item.json'), get('en_US', 'item.json'),
    get('de_DE', 'runesReforged.json'), get('de_DE', 'summoner.json'),
  ]);
  return { version: v, offline: false, champions, itemsDe, itemsEn, runes, summoners };
}

function parseTable() {
  const db = {};
  for (const line of window.CHAMPION_TABLE.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const [id, roles, arch, counters, strong, keystone, core, boots] = t.split('|');
    const list = (s) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : []);
    db[id] = {
      roles: list(roles), arch, counters: list(counters), strong: list(strong),
      keystone: keystone || null, core: core ? list(core) : null, boots: boots || null, curated: true,
    };
  }
  return db;
}

// Für neue Champions ohne kuratierte Daten: Archetyp/Lane aus Riot-Tags ableiten
function guessEntry(c) {
  const tags = c.tags || [];
  const magic = (c.info?.magic || 0) > (c.info?.attack || 0);
  let arch = 'bruiser', roles = ['top'];
  if (tags[0] === 'Marksman') { arch = 'marksman_crit'; roles = ['adc']; }
  else if (tags[0] === 'Support') { arch = magic ? 'enchanter' : 'engage_support'; roles = ['support']; }
  else if (tags[0] === 'Mage') { arch = 'ap_burst'; roles = ['mid']; }
  else if (tags[0] === 'Assassin') { arch = magic ? 'ap_assassin' : 'lethality'; roles = ['mid']; }
  else if (tags[0] === 'Tank') { arch = 'tank'; roles = ['top']; }
  else if (magic) { arch = 'ap_bruiser'; }
  return { roles, arch, counters: [], strong: [], keystone: null, core: null, boots: null, curated: false };
}

function indexItems(itemsEn, itemsDe) {
  const map = {};
  for (const [id, it] of Object.entries(itemsEn.data)) {
    if (it.maps && it.maps['11'] === false) continue;
    if (it.requiredAlly || it.requiredChampion) continue;
    const key = it.name.toLowerCase();
    if (!map[key] || Number(id) < Number(map[key])) map[key] = id;
  }
  S.itemIdByName = map;
  S.itemsDe = itemsDe.data;
}

async function init() {
  setupStaticUi();
  let data;
  try {
    data = await loadData();
  } catch (e) {
    $('#patch').textContent = 'Fehler beim Laden';
    $('#results').innerHTML = `<div class="panel"><h3>Daten konnten nicht geladen werden</h3><p>${esc(e.message || e)}</p><p>Beim ersten Start wird eine Internetverbindung benötigt.</p></div>`;
    return;
  }
  S.version = data.version;
  S.champs = data.champions.data;
  for (const c of Object.values(S.champs)) S.byKey[c.key] = c.id;
  const table = parseTable();
  for (const id of Object.keys(S.champs)) S.db[id] = table[id] || guessEntry(S.champs[id]);
  indexItems(data.itemsEn, data.itemsDe);
  S.runes = data.runes;
  S.spells = data.summoners.data;
  $('#patch').textContent = `Patch ${data.version}${data.offline ? ' · offline (Cache)' : ''}`;
  setupSearch();
  setupDraft();
  setupLcu();
}

// ---------------------------------------------------------------------------
// Helfer für Bilder / Namen
// ---------------------------------------------------------------------------
const champName = (id) => S.champs[id]?.name || id;
const champImg = (id) => (S.champs[id] ? `${CDN}/${S.version}/img/champion/${S.champs[id].image.full}` : '');
const exists = (id) => !!S.champs[id];

function itemHtml(name) {
  const id = S.itemIdByName[name.toLowerCase()];
  const it = id && S.itemsDe[id];
  if (!it) return `<div class="item missing" data-tip-title="${esc(name)}">${esc(name)}</div>`;
  return `<div class="item" data-item="${id}"><img src="${CDN}/${S.version}/img/item/${id}.png" alt="${esc(it.name)}" loading="lazy"></div>`;
}
const itemsHtml = (names, sep = '') => names.map(itemHtml).join(sep);

function findRune(key) {
  for (const tree of S.runes) {
    if (tree.key === key) return { tree, rune: null };
    for (const slot of tree.slots) for (const r of slot.runes) if (r.key === key) return { tree, rune: r };
  }
  return null;
}
function spellHtml(id) {
  const sp = S.spells[id];
  if (!sp) return '';
  return `<div class="item" data-spell="${id}"><img src="${CDN}/${S.version}/img/spell/${sp.image.full}" alt="${esc(sp.name)}"></div>`;
}

// ---------------------------------------------------------------------------
// Counter-Logik
// ---------------------------------------------------------------------------
// Wer countert "id"? (explizit + Rückschluss aus "countert selbst" der anderen)
function countersOf(id) {
  const res = new Map();
  (S.db[id]?.counters || []).forEach((c, i) => exists(c) && res.set(c, (res.get(c) || 0) + 3 - i * 0.2));
  for (const [other, d] of Object.entries(S.db)) {
    if (other !== id && d.strong.includes(id)) res.set(other, (res.get(other) || 0) + 1.5);
  }
  return res;
}
// Wen countert "id"?
function strongVs(id) {
  const res = new Map();
  (S.db[id]?.strong || []).forEach((c, i) => exists(c) && res.set(c, (res.get(c) || 0) + 3 - i * 0.2));
  for (const [other, d] of Object.entries(S.db)) {
    if (other !== id && d.counters.includes(id)) res.set(other, (res.get(other) || 0) + 1.5);
  }
  return res;
}
function sortedByRole(map, role) {
  let arr = [...map.entries()].sort((a, b) => b[1] - a[1]);
  if (role) {
    const inLane = arr.filter(([c]) => S.db[c]?.roles.includes(role));
    if (inLane.length >= 3) arr = inLane;
  }
  return arr;
}
// > 0 = Vorteil für "me"
function matchupScore(me, enemy) {
  const a = S.db[me], b = S.db[enemy];
  let s = 0;
  if (a.strong.includes(enemy)) s += 2;
  if (b.counters.includes(me)) s += 2;
  if (a.counters.includes(enemy)) s -= 2;
  if (b.strong.includes(me)) s -= 2;
  return s;
}
function verdict(score) {
  if (score >= 2) return { cls: 'good', text: score >= 4 ? 'Starker Vorteil' : 'Vorteil' };
  if (score <= -2) return { cls: 'bad', text: score <= -4 ? 'Schweres Matchup' : 'Nachteil' };
  return { cls: 'mid', text: 'Ausgeglichen' };
}
// ---------------------------------------------------------------------------
// Team-Score: wie gut passt ein Champion gegen das ganze Gegnerteam?
// ---------------------------------------------------------------------------
const GROUP = {
  lethality: 'assassin', ap_assassin: 'assassin',
  tank: 'tank', engage_support: 'tank',
  bruiser: 'fighter', duelist: 'fighter', crit_fighter: 'fighter', ap_bruiser: 'fighter',
  ap_control: 'squishy', ap_dps: 'squishy', ap_burst: 'squishy', ap_onhit: 'squishy',
  marksman_crit: 'squishy', marksman_onhit: 'squishy', marksman_spell: 'squishy', enchanter: 'squishy',
};
const MARKSMEN = new Set(['marksman_crit', 'marksman_onhit', 'marksman_spell']);
// Wie stark Archetyp a Archetyp b "schlägt" (nur positive Vorteile, wird unten gegeneinander verrechnet)
function archBeats(a, b) {
  const ga = GROUP[a], gb = GROUP[b];
  let v = 0;
  if (ga === 'assassin' && gb === 'squishy') v += 1;                       // Assassinen töten Squishies
  if (ga === 'tank' && gb === 'assassin') v += 1;                          // Tanks lassen Assassinen abprallen
  if (ga === 'fighter' && gb === 'assassin') v += 0.5;                     // Kämpfer überleben den Burst
  if (ga === 'fighter' && (MARKSMEN.has(b) || b === 'enchanter')) v += 0.5; // Kämpfer springen auf die Backline
  if (a === 'ap_control' && gb === 'fighter') v += 0.5;                    // Kontroll-Magier kiten Kämpfer
  if (gb === 'tank' && ['duelist', 'marksman_onhit', 'ap_dps', 'ap_bruiser'].includes(a)) v += 1; // %-Schaden gegen Tanks
  if (gb === 'tank' && a === 'bruiser') v += 0.5;
  if (a === 'engage_support' && (MARKSMEN.has(b) || b === 'ap_control')) v += 0.5;
  if (ga === 'tank' && b === 'marksman_crit') v += 0.5;                    // Rüstung gegen Crit
  return v;
}
const archAdv = (a, b) => archBeats(a, b) - archBeats(b, a);

// Bewertet Champion c gegen alle Gegner. Direkte Matchups zählen voll (gleiche Lane 1,5-fach),
// die Klassen-Logik ergänzt das für Gegner ohne direkte Daten.
function teamScore(c, enemies, pos) {
  let total = 0;
  const good = [], bad = [];
  for (const e of enemies) {
    const direct = matchupScore(c, e) * (S.db[e].roles[0] === pos ? 1.5 : 1);
    const cls = archAdv(S.db[c].arch, S.db[e].arch);
    const v = direct + cls;
    total += v;
    if (v >= 0.5) good.push(e); else if (v <= -0.5) bad.push(e);
  }
  return { c, pos, score: Math.round(total * 10) / 10, good, bad };
}

const strengthLabel = (v, good) => (v >= 4 ? (good ? 'Hart-Counter' : 'Countert dich hart') : v >= 2.5 ? (good ? 'Guter Pick' : 'Countert dich') : (good ? 'Leichter Vorteil' : 'Leicht im Nachteil'));

// ---------------------------------------------------------------------------
// Build-Zusammenstellung
// ---------------------------------------------------------------------------
function buildFor(id, role) {
  const d = S.db[id];
  const a = window.BUILDS[d.arch] || window.BUILDS.bruiser;
  let core = [...(d.core || a.core)];
  let late = a.late.filter((x) => !core.includes(x));
  let starter = a.starter;

  if (role === 'support') {
    starter = ['World Atlas', 'Health Potion'];
    const sItem = window.SUPPORT_ITEM[d.arch] || window.SUPPORT_ITEM.default;
    if (!core.some((x) => SUPPORT_QUEST_ITEMS.has(x))) core = [sItem, ...core.slice(0, 2)];
  } else {
    core = core.filter((x) => !SUPPORT_QUEST_ITEMS.has(x));
    while (core.length < 3 && late.length) core.push(late.shift());
    if (role === 'jungle') starter = [window.JUNGLE_PET[d.arch] || window.JUNGLE_PET.default, 'Health Potion'];
    else if (SUPPORT_QUEST_ITEMS.has(starter[0])) starter = ["Doran's Ring", 'Health Potion'];
  }
  const boots = d.boots === '-' ? null : d.boots || a.boots;
  const keystone = d.keystone || a.keystone;
  const primary = findRune(keystone)?.tree.key || a.primary;
  let secondary = a.secondary;
  if (secondary === primary) secondary = primary === 'Inspiration' ? 'Resolve' : 'Inspiration';
  let spells = window.SPELLS_BY_ROLE[role] || window.SPELLS_BY_ROLE.mid;
  if (role === 'top' && d.arch === 'crit_fighter') spells = ['SummonerFlash', 'SummonerDot'];
  return { arch: a, core, late, starter, boots, keystone, primary, secondary, spells };
}


// ---------------------------------------------------------------------------
// Grundaufbau / Events
// ---------------------------------------------------------------------------
function normalize(s) { return s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''); }

function setupStaticUi() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-open]');
    if (t) openChampion(t.dataset.open, t.dataset.role || null, t.dataset.vs || null);
  });
  $('#sheetClose').addEventListener('click', () => closeChampion());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet').hidden) closeChampion(); });
  // Zurück-Taste (Handy/Browser) schließt das Champion-Fenster
  window.addEventListener('popstate', () => { if (!$('#sheet').hidden) hideSheet(); });
  setupTooltip();
}

function setupSearch() {
  const mount = () => makePicker($('#searchPicker'), (id) => { openChampion(id); mount(); }, null, 'Champion suchen …');
  mount();
}

// ---------------------------------------------------------------------------
// Draft (eine Seite): meine Lane, mein Team, Gegnerteam, Pool
// ---------------------------------------------------------------------------
const emptyDraft = (old = {}) => ({
  myLane: old.myLane || 'jungle',
  allies: { top: null, jungle: null, mid: null, adc: null, support: null },
  enemies: [null, null, null, null, null],
  pool: old.pool || [],
});

function setupDraft() {
  const saved = store.get('draft', null);
  const old = store.get('cs', null); // Pool aus älterer Version übernehmen
  S.draft = saved ? { ...emptyDraft(saved), ...saved } : emptyDraft({ pool: old?.pool || [], myLane: old?.pos !== 'all' ? old?.pos : 'jungle' });
  $('#draftReset').addEventListener('click', () => { S.draft = emptyDraft(S.draft); renderDraft(); });
  $('#draft').addEventListener('click', (e) => {
    const lane = e.target.closest('[data-lane]');
    if (lane) { S.draft.myLane = lane.dataset.lane; renderDraft(); return; }
    const clr = e.target.closest('[data-clear]');
    if (clr) {
      const [side, k] = clr.dataset.clear.split(':');
      if (side === 'a') S.draft.allies[k] = null; else S.draft.enemies[+k] = null;
      renderDraft();
      return;
    }
    const pr = e.target.closest('[data-pool-rm]');
    if (pr) { S.draft.pool = S.draft.pool.filter((x) => x !== pr.dataset.poolRm); renderDraft(); }
  });
  renderDraft();
}

function renderDraft() {
  const d = S.draft;
  store.set('draft', d);
  $('#myLane').innerHTML = [...ROLES, ['all', 'Egal']].map(([k, n]) =>
    `<button data-lane="${k}" class="${k === d.myLane ? 'active' : ''}">${n}</button>`).join('');

  $('#allySlots').innerHTML = ROLES.map(([r, n]) => {
    const me = r === d.myLane;
    return `<div class="slot${me ? ' me' : ''}"><span class="slot-lane">${me ? 'Du' : n}</span>
      <div class="picker" id="ally-${r}"></div>
      <button class="cs-clear" data-clear="a:${r}" aria-label="${n} leeren">×</button></div>`;
  }).join('');
  ROLES.forEach(([r, n]) => makePicker($(`#ally-${r}`), (id) => { d.allies[r] = id; renderDraft(); }, d.allies[r],
    r === d.myLane ? `Dein Pick (${n}) – noch offen` : `${n} …`, r));

  $('#enemySlots').innerHTML = d.enemies.map((_, i) => `<div class="slot"><span class="slot-lane">${i + 1}</span>
      <div class="picker" id="enemy-${i}"></div>
      <button class="cs-clear" data-clear="e:${i}" aria-label="Gegner ${i + 1} leeren">×</button></div>`).join('');
  d.enemies.forEach((id, i) => makePicker($(`#enemy-${i}`), (pick) => { d.enemies[i] = pick; renderDraft(); }, id, `Gegner ${i + 1} …`));

  $('#poolCount').textContent = d.pool.length ? `(${d.pool.map(champName).join(', ')})` : '';
  $('#poolChips').innerHTML = d.pool.filter((c) => S.champs[c]).map((c) =>
    `<button class="chip" data-pool-rm="${c}" title="Aus Pool entfernen"><img src="${champImg(c)}" alt="">${esc(champName(c))} <span>×</span></button>`).join('')
    || '<span class="small">Noch leer – füge deine Main-Champions hinzu (z. B. Lee Sin, Vi).</span>';
  makePicker($('#poolAdd'), (id) => { if (!d.pool.includes(id)) d.pool.push(id); renderDraft(); }, null, 'Champion zum Pool hinzufügen …');

  renderResults();
}

// ---------------------------------------------------------------------------
// Teamzusammenstellung: was fehlt meinem Team?
// ---------------------------------------------------------------------------
const dmgOf = (c) => (window.BUILDS[S.db[c].arch] || window.BUILDS.bruiser).dmg;
const PCT_DMG = new Set(['duelist', 'marksman_onhit', 'ap_dps', 'ap_bruiser']);

function teamNeeds(allies, enemies) {
  const needs = [];
  const g = (c) => GROUP[S.db[c].arch];
  const ap = allies.filter((c) => dmgOf(c) === 'AP').length;
  const ad = allies.filter((c) => dmgOf(c) === 'AD').length;
  const front = allies.reduce((s, c) => s + (g(c) === 'tank' ? 1 : ['bruiser', 'ap_bruiser'].includes(S.db[c].arch) ? 0.5 : 0), 0);
  const engage = allies.filter((c) => g(c) === 'tank' || window.CC_HEAVY.has(c)).length;
  const enemySquishy = enemies.filter((c) => g(c) === 'squishy').length;
  const enemyDivers = enemies.filter((c) => g(c) === 'assassin' || ['duelist', 'crit_fighter', 'bruiser'].includes(S.db[c].arch)).length;
  const enemyTanks = enemies.filter((c) => g(c) === 'tank').length;

  if (allies.length >= 2 && ap === 0) needs.push({ key: 'ap', label: 'Magieschaden (AP)', why: 'Euer Team macht nur AD-Schaden – der Gegner kauft sonst einfach Rüstung.', w: 2, fit: (c) => (dmgOf(c) === 'AP' ? 1 : 0) });
  if (allies.length >= 2 && ad === 0) needs.push({ key: 'ad', label: 'Körperlicher Schaden (AD)', why: 'Euer Team macht nur AP-Schaden.', w: 2, fit: (c) => (dmgOf(c) === 'AD' ? 1 : 0) });
  if (allies.length >= 1 && front < 1) needs.push({ key: 'tank', label: 'Tank / Frontline', why: 'Niemand kann vorne Schaden einstecken.', w: 2.5, fit: (c) => (g(c) === 'tank' ? 1 : ['bruiser', 'ap_bruiser'].includes(S.db[c].arch) ? 0.5 : 0) });
  if (allies.length >= 1 && engage < 1) needs.push({ key: 'engage', label: 'Engage / Kontrolle', why: 'Niemand kann Kämpfe starten oder Gegner festhalten.', w: 1.5, fit: (c) => (g(c) === 'tank' || window.CC_HEAVY.has(c) ? 1 : 0) });
  if (enemySquishy >= 3 && !allies.some((c) => g(c) === 'assassin')) needs.push({ key: 'assassin', label: 'Assassine', why: `Der Gegner hat ${enemySquishy} verwundbare Champions (Schützen/Magier).`, w: 1.5, fit: (c) => (g(c) === 'assassin' ? 1 : 0) });
  if (enemyDivers >= 3 && !allies.some((c) => S.db[c].arch === 'enchanter' || g(c) === 'tank')) needs.push({ key: 'peel', label: 'Schutz (Peel)', why: `Der Gegner hat ${enemyDivers} Champions, die auf eure Backline springen.`, w: 1.5, fit: (c) => (S.db[c].arch === 'enchanter' || g(c) === 'tank' ? 1 : 0) });
  if (enemyTanks >= 2 && !allies.some((c) => PCT_DMG.has(S.db[c].arch))) needs.push({ key: 'pct', label: 'Prozent-Schaden gegen Tanks', why: `Der Gegner hat ${enemyTanks} Tanks.`, w: 1.5, fit: (c) => (PCT_DMG.has(S.db[c].arch) ? 1 : 0) });
  return needs;
}

// Gesamtbewertung eines Kandidaten: gegen Gegnerteam + was er meinem Team bringt
function draftScore(c, lane, enemies, needs) {
  const t = enemies.length ? teamScore(c, enemies, lane) : { c, pos: lane, score: 0, good: [], bad: [] };
  let bonus = 0;
  const fills = [];
  for (const n of needs) {
    const f = n.fit(c);
    if (f > 0) { bonus += n.w * f; fills.push(f < 1 ? `etwas ${n.label}` : n.label); }
  }
  return { ...t, score: Math.round((t.score + bonus) * 10) / 10, vsScore: t.score, fills };
}

const scoreCls = (v) => (v >= 1 ? 'good' : v <= -1 ? 'bad' : 'mid');
const signed = (v) => `${v > 0 ? '+' : ''}${v}`;

function recCardHtml(r, showLane = false) {
  const names = (ids) => ids.map(champName).join(', ');
  return `<button class="centry rec ${scoreCls(r.score)}" data-open="${r.c}" data-role="${r.pos}">
      <img src="${champImg(r.c)}" alt=""><div><div class="n">${esc(champName(r.c))} <span class="sc ${scoreCls(r.score)}">${signed(r.score)}</span>${showLane ? ` <span class="small">${ROLE_NAME[r.pos]}</span>` : ''}</div>
      ${r.fills?.length ? `<div class="s fill">Bringt: ${esc(r.fills.join(', '))}</div>` : ''}
      ${r.good.length ? `<div class="s good">Gut gegen: ${esc(names(r.good))}</div>` : ''}
      ${r.bad.length ? `<div class="s bad">Schwer gegen: ${esc(names(r.bad))}</div>` : ''}</div></button>`;
}

function enemySummary(enemies) {
  const n = { AD: 0, AP: 0, tank: 0, assassin: 0, heal: 0, cc: 0 };
  for (const e of enemies) {
    const dmg = dmgOf(e);
    if (dmg === 'AD') n.AD++; else if (dmg === 'AP') n.AP++;
    if (GROUP[S.db[e].arch] === 'tank') n.tank++;
    if (GROUP[S.db[e].arch] === 'assassin') n.assassin++;
    if (window.HEAL_HEAVY.has(e)) n.heal++;
    if (window.CC_HEAVY.has(e)) n.cc++;
  }
  const tips = [];
  if (n.AD >= 3) tips.push(`${n.AD}× AD-Schaden → Rüstung lohnt sich (Plated Steelcaps, Randuin, Thornmail)`);
  if (n.AP >= 3) tips.push(`${n.AP}× AP-Schaden → Magieresistenz lohnt sich (Mercury, Force of Nature, Maw)`);
  if (n.tank >= 2) tips.push(`${n.tank} Tanks → Prozent-Schaden einplanen (Black Cleaver, BotRK, Liandry, Lord Dominik)`);
  if (n.assassin >= 2) tips.push(`${n.assassin} Assassinen → nicht allein rumlaufen, ggf. Zhonya / Guardian Angel / Death's Dance`);
  if (n.heal >= 2) tips.push(`${n.heal} Champions mit viel Heilung → Anti-Heal früh kaufen`);
  if (n.cc >= 3) tips.push(`Viel Kontrolle (${n.cc}) → Mercury's Treads / Tenacity`);
  return tips;
}

// ---------------------------------------------------------------------------
// Ergebnisse
// ---------------------------------------------------------------------------
function renderResults() {
  const d = S.draft;
  const out = $('#results');
  const enemies = d.enemies.filter((e) => e && S.champs[e]);
  const allyEntries = ROLES.map(([r]) => [r, d.allies[r]]).filter(([, c]) => c && S.champs[c]);
  const myPick = d.myLane !== 'all' && S.champs[d.allies[d.myLane]] ? d.allies[d.myLane] : null;
  const teammates = allyEntries.filter(([r]) => r !== d.myLane).map(([, c]) => c);
  if (!enemies.length && !teammates.length && !myPick) {
    out.innerHTML = `<div class="panel hint"><h3>So funktioniert's</h3>
      <p>1. Wähle oben <b>deine Lane</b>. 2. Trag ein, was <b>dein Team</b> und der <b>Gegner</b> gepickt haben – ein paar Buchstaben reichen.
      3. Hier erscheint sofort, <b>welchen Champion du picken solltest</b>: passend gegen das Gegnerteam und dazu, was deinem Team noch fehlt.</p>
      <p class="small">Tipp: Antippen eines Champions öffnet Build, Runen, Counter und Matchup.</p></div>`;
    return;
  }
  const taken = new Set([...enemies, ...allyEntries.map(([, c]) => c)]);
  const needs = teamNeeds(teammates, enemies);
  const openLanes = ROLES.map(([r]) => r).filter((r) => !d.allies[r]);
  const candidates = (lane) => Object.keys(S.champs).filter((c) => S.db[c].roles.includes(lane) && !taken.has(c))
    .map((c) => draftScore(c, lane, enemies, needs)).sort((a, b) => b.score - a.score);

  let html = '';

  // 1) Was dem Team fehlt
  html += `<div class="panel"><h3>Was euer Team braucht</h3>${
    needs.length
      ? `<div class="needs">${needs.map((n) => `<div class="need"><b>${esc(n.label)}</b><span>${esc(n.why)}</span></div>`).join('')}</div>`
      : `<p class="small">${teammates.length ? 'Euer Team wirkt ausgewogen – nimm einfach den stärksten Pick gegen den Gegner.' : 'Trag die Picks deines Teams ein, dann sehe ich, was noch fehlt (Tank, AP, Engage …).'}</p>`
  }</div>`;

  // 2) Empfehlung für mich
  if (d.myLane !== 'all') {
    const lane = d.myLane;
    if (myPick) {
      const mine = draftScore(myPick, lane, enemies, needs);
      const card = (e) => {
        const v = verdict(matchupScore(myPick, e) + archAdv(S.db[myPick].arch, S.db[e].arch));
        return `<button class="centry ${v.cls}" data-open="${myPick}" data-role="${lane}" data-vs="${e}"><img src="${champImg(e)}" alt=""><div><div class="n">${esc(champName(e))}</div><div class="s ${v.cls}">${v.text}</div></div></button>`;
      };
      html += `<div class="panel list-good"><h3>Dein Pick: ${esc(champName(myPick))} · ${ROLE_NAME[lane]} <span class="sc ${scoreCls(mine.score)}">${signed(mine.score)}</span></h3>
        ${mine.fills.length ? `<p class="small">Bringt deinem Team: ${esc(mine.fills.join(', '))}</p>` : ''}
        <button class="btn" data-open="${myPick}" data-role="${lane}">Build &amp; Runen für ${esc(champName(myPick))}</button>
        ${enemies.length ? `<h3 class="sub">Gegen jeden Gegner (antippen = Matchup-Tipps)</h3><div class="team">${enemies.map(card).join('')}</div>` : ''}</div>`;
    } else {
      const list = candidates(lane);
      const poolList = d.pool.filter((c) => S.champs[c] && !taken.has(c) && S.db[c].roles.includes(lane))
        .map((c) => draftScore(c, lane, enemies, needs)).sort((a, b) => b.score - a.score);
      html += `<div class="panel list-good"><h3>Was du picken solltest – ${ROLE_NAME[lane]}</h3>
        ${poolList.length ? `<h3 class="sub">Aus deinem Pool</h3><div class="clist wide">${poolList.map((r) => recCardHtml(r)).join('')}</div><h3 class="sub">Alle Champions</h3>` : ''}
        <div class="clist wide">${list.filter((r) => r.score > 0 && !poolList.some((x) => x.c === r.c)).slice(0, 8).map((r) => recCardHtml(r)).join('') || '<p class="none">Noch keine klare Empfehlung – trag mehr Picks ein.</p>'}</div>
        ${enemies.length ? (() => {
          const avoid = list.filter((r) => r.score < 0).slice(-4).reverse();
          return avoid.length ? `<h3 class="sub bad">Lieber nicht</h3><div class="clist wide">${avoid.map((r) => recCardHtml(r)).join('')}</div>` : '';
        })() : ''}</div>`;
    }
  }

  // 3) Andere offene Lanes (für dein Team bzw. wenn deine Lane egal ist)
  const others = openLanes.filter((r) => r !== d.myLane);
  if (others.length) {
    const block = others.map((r) => `<div class="lane-block"><div class="lane-title">${ROLE_NAME[r]}</div>
      <div class="clist wide">${candidates(r).filter((x) => x.score > 0).slice(0, 3).map((x) => recCardHtml(x)).join('') || '<p class="none">Keine klare Empfehlung.</p>'}</div></div>`).join('');
    html += d.myLane === 'all'
      ? `<div class="panel list-good"><h3>Beste Picks für die offenen Lanes</h3>${block}</div>`
      : `<details class="panel"><summary><h3>Vorschläge für deine Mitspieler (offene Lanes)</h3></summary>${block}</details>`;
  }

  // 4) Gegner-Analyse
  const tips = enemySummary(enemies);
  if (tips.length) html += `<div class="panel"><h3>Gegnerteam-Analyse & Items</h3>${tips.map((t) => `<div class="tip">${esc(t)}</div>`).join('')}</div>`;

  out.innerHTML = html;
}

// ---------------------------------------------------------------------------
// Champion-Fenster (Build, Counter, Matchup)
// ---------------------------------------------------------------------------
function openChampion(id, role = null, vs = null) {
  if (!S.champs[id]) return;
  const d = S.db[id];
  S.current = id;
  S.currentRole = role && d.roles.includes(role) ? role : d.roles[0];
  if (vs !== null) S.matchEnemy = vs;
  else if (S.matchEnemy === id || !S.matchEnemy) {
    // Standard-Gegner: der passende Gegner aus dem Draft, falls vorhanden
    const en = S.draft.enemies.filter(Boolean);
    S.matchEnemy = en.find((e) => S.db[e].roles[0] === S.currentRole) || null;
  }
  renderChampion();
  const sheet = $('#sheet');
  if (sheet.hidden) {
    sheet.hidden = false;
    document.body.classList.add('sheet-open');
    try { history.pushState({ sheet: 1 }, ''); } catch { /* egal */ }
  }
  $('#sheetBody').scrollTop = 0;
}
function hideSheet() {
  $('#sheet').hidden = true;
  document.body.classList.remove('sheet-open');
  $('#tooltip').hidden = true;
}
function closeChampion() {
  if ($('#sheet').hidden) return;
  if (history.state && history.state.sheet) history.back(); else hideSheet();
}

function uggUrl(id, role) {
  const slug = id === 'MonkeyKing' ? 'wukong' : id.toLowerCase();
  return `https://u.gg/lol/champions/${slug}/build?role=${role === 'mid' ? 'middle' : role}`;
}

function centry(id, val, good, role) {
  return `<button class="centry ${good ? 'good' : 'bad'}" data-open="${id}" ${role && S.db[id].roles.includes(role) ? `data-role="${role}"` : ''} title="${esc(champName(id))} öffnen">
    <img src="${champImg(id)}" alt=""><div><div class="n">${esc(champName(id))}</div><div class="s">${strengthLabel(val, good)}</div></div></button>`;
}

function renderChampion() {
  const id = S.current, role = S.currentRole, c = S.champs[id], d = S.db[id];
  const b = buildFor(id, role);
  const key = findRune(b.keystone);
  const prim = findRune(b.primary)?.tree, sec = findRune(b.secondary)?.tree;
  const runeImg = (r) => (r ? `https://ddragon.leagueoflegends.com/cdn/img/${r.icon}` : '');

  const bad = sortedByRole(countersOf(id), role).slice(0, 10);
  const good = sortedByRole(strongVs(id), role).slice(0, 10);

  const page = $('#champPage');
  page.innerHTML = `
    <div class="hero" style="background-image:url('${CDN}/img/champion/splash/${id}_0.jpg')">
      <img class="portrait" src="${champImg(id)}" alt="">
      <div>
        <h1>${esc(c.name)}</h1>
        <div class="title">${esc(c.title)}</div>
        <span class="tag">${esc(b.arch.label)}</span><span class="tag">Schaden: ${b.arch.dmg}</span>
        ${d.roles.map((r) => `<span class="tag">${ROLE_NAME[r]}</span>`).join('')}
      </div>
      <div class="actions">
        <button class="btn" id="uggBtn">Live-Statistik auf u.gg ↗</button>
      </div>
    </div>

    <div class="role-tabs" id="roleTabs">
      ${d.roles.map((r) => `<button data-r="${r}" class="${r === role ? 'active' : ''}">${ROLE_NAME[r]}</button>`).join('')}
    </div>

    <div class="cols">
      <div class="panel span">
        <h3>Beste Build – ${ROLE_NAME[role]}</h3>
        <div class="build-row"><div class="lbl">Runen</div>
          <div class="rune-block">
            ${key?.rune ? `<img class="key" src="${runeImg(key.rune)}" data-rune="${b.keystone}" alt="">` : ''}
            <div><b>${esc(key?.rune?.name || b.keystone)}</b><div class="small">${esc(prim?.name || '')} + ${esc(sec?.name || '')}</div></div>
            ${prim ? `<img class="tree" src="${runeImg(prim)}" alt="" title="${esc(prim.name)}">` : ''}
            ${sec ? `<img class="tree" src="${runeImg(sec)}" alt="" title="${esc(sec.name)}">` : ''}
          </div>
        </div>
        <div class="build-row"><div class="lbl">Beschwörer</div><div class="items">${b.spells.map(spellHtml).join('')}</div></div>
        <div class="build-row"><div class="lbl">Start-Items</div><div class="items">${itemsHtml(b.starter)}</div></div>
        <div class="build-row"><div class="lbl">Kern-Build</div><div class="items">${itemsHtml(b.core, '<span class="arrow">▶</span>')}${b.boots ? `<span class="arrow">+</span>${itemHtml(b.boots)}` : ''}</div></div>
        <div class="build-row"><div class="lbl">Spätes Spiel</div><div class="items">${itemsHtml(b.late)}</div></div>
        ${d.curated ? '' : '<p class="small">Für diesen Champion gibt es noch keine kuratierten Daten – Build wurde aus der Champion-Klasse abgeleitet. Für genaue Werte: u.gg-Button oben.</p>'}
      </div>

      <div class="panel list-bad">
        <h3>Schwer gegen (diese countern ${esc(c.name)})</h3>
        <div class="clist">${bad.map(([o, v]) => centry(o, v, false, role)).join('') || '<p class="none">Keine Daten.</p>'}</div>
      </div>
      <div class="panel list-good">
        <h3>Stark gegen (${esc(c.name)} countert diese)</h3>
        <div class="clist">${good.map(([o, v]) => centry(o, v, true, role)).join('') || '<p class="none">Keine Daten.</p>'}</div>
      </div>

      <div class="panel span" id="matchupPanel">
        <h3>Matchup-Check</h3>
        <p class="muted">Gegen wen spielst du? Wähle den gegnerischen Champion für Einschätzung, Tipps und Gegen-Items.</p>
        <div class="picker" id="matchPicker"></div>
        <div id="matchupResult"></div>
      </div>
    </div>
    <p class="disclaimer">Counter- und Build-Daten sind kuratierte Erfahrungswerte und ändern sich mit Patches. Champion-, Item- und Runendaten kommen live von Riot (Data Dragon). Rift Counter ist nicht mit Riot Games verbunden.</p>
  `;
  $('#roleTabs').addEventListener('click', (e) => {
    const t = e.target.closest('button[data-r]');
    if (t) { S.currentRole = t.dataset.r; renderChampion(); }
  });
  $('#uggBtn').addEventListener('click', () => {
    const url = uggUrl(id, role);
    if (window.api) window.api.openExternal(url); else window.open(url, '_blank');
  });
  makePicker($('#matchPicker'), (enemy) => { S.matchEnemy = enemy; renderMatchup(); }, S.matchEnemy, 'Gegner wählen …');
  renderMatchup();
}

function counterItemsFor(me, enemy) {
  const mine = window.BUILDS[S.db[me].arch] || window.BUILDS.bruiser;
  const theirs = window.BUILDS[S.db[enemy].arch] || window.BUILDS.bruiser;
  const pool = window.COUNTER_ITEMS[mine.cls] || window.COUNTER_ITEMS.fighter;
  const out = [];
  const dmg = theirs.dmg === 'AP' ? 'AP' : theirs.dmg === 'AD' ? 'AD' : null;
  if (dmg) out.push([`Gegen ${dmg}-Schaden`, pool[dmg]]);
  else out.push(['Gegen gemischten Schaden', [pool.AD[0], pool.AP[0], pool.AD[1], pool.AP[1]]]);
  if (window.HEAL_HEAVY.has(enemy)) out.push(['Anti-Heilung', pool.heal]);
  if (theirs.cls === 'tank') out.push(['Gegen Tanks', pool.tank]);
  if (window.CC_HEAVY.has(enemy)) out.push(['Gegen Kontrolle (CC)', pool.cc]);
  return out;
}

function renderMatchup() {
  const box = $('#matchupResult');
  if (!box) return;
  const me = S.current, enemy = S.matchEnemy;
  if (!enemy || !S.champs[enemy]) { box.innerHTML = ''; return; }
  const sc = matchupScore(me, enemy);
  const v = verdict(sc);
  const ea = window.BUILDS[S.db[enemy].arch] || window.BUILDS.bruiser;
  const known = sc !== 0 || S.db[me].counters.includes(enemy) || S.db[me].strong.includes(enemy);
  let advice;
  if (v.cls === 'good') advice = `Du hast hier den Vorteil. Spiele aggressiv in deinen Stärke-Phasen, zwinge Trades und baue früh einen Vorsprung auf.`;
  else if (v.cls === 'bad') advice = `${esc(champName(enemy))} ist ein unangenehmer Gegner. Spiele sicher, farme unter dem Turm, hol dir Hilfe vom Jungler und skaliere in Teamfights.`;
  else advice = known ? 'Ausgeglichenes Matchup – Skill und Jungle-Hilfe entscheiden.' : 'Keine speziellen Daten zu diesem Matchup – spiele es nach Klassen-Stärken.';
  box.innerHTML = `
    <div class="verdict">
      <div class="vs"><img src="${champImg(me)}" alt=""> VS <img src="${champImg(enemy)}" alt=""></div>
      <span class="badge ${v.cls}">${v.text}</span>
      <span class="small">Gegner: ${esc(ea.label)} · ${ea.dmg}-Schaden</span>
      <button class="btn" data-open="${enemy}" data-vs="${me}">Aus Sicht von ${esc(champName(enemy))} ansehen</button>
    </div>
    <div class="tip">${advice}</div>
    <div class="tip">${esc(window.ARCH_TIPS[S.db[enemy].arch] || '')}</div>
    <h3 style="margin-top:14px">Situative Items in diesem Matchup</h3>
    ${counterItemsFor(me, enemy).map(([l, items]) => `<div class="build-row"><div class="lbl">${l}</div><div class="items">${itemsHtml(items)}</div></div>`).join('')}
  `;
}

// ---------------------------------------------------------------------------
// Champion-Auswahl (Suchfeld mit Dropdown)
// ---------------------------------------------------------------------------
function makePicker(root, onPick, selected, placeholder, preferRole = null) {
  root.innerHTML = `
    <div class="sel">${selected && S.champs[selected] ? `<img src="${champImg(selected)}" alt="">` : ''}
      <input class="search" placeholder="${esc(placeholder)}" value="${selected && S.champs[selected] ? esc(champName(selected)) : ''}" autocomplete="off">
    </div><div class="dropdown" hidden></div>`;
  const input = $('input', root), dd = $('.dropdown', root);
  let hl = 0, matches = [];
  const render = () => {
    const q = normalize(input.value);
    matches = Object.values(S.champs).filter((c) => !q || normalize(c.name).includes(q) || normalize(c.id).includes(q))
      .sort((a, b) => {
        const as = normalize(a.name).startsWith(q) ? 0 : 1, bs = normalize(b.name).startsWith(q) ? 0 : 1;
        const ar = preferRole && S.db[a.id].roles.includes(preferRole) ? 0 : 1, br = preferRole && S.db[b.id].roles.includes(preferRole) ? 0 : 1;
        return as - bs || ar - br || a.name.localeCompare(b.name, 'de');
      }).slice(0, 40);
    hl = 0;
    dd.innerHTML = matches.map((c, i) => `<button data-p="${c.id}" class="${i === 0 ? 'hl' : ''}"><img src="${champImg(c.id)}" alt="">${esc(c.name)}</button>`).join('');
    dd.hidden = !matches.length;
  };
  input.addEventListener('focus', () => { input.select(); render(); });
  input.addEventListener('input', render);
  input.addEventListener('blur', () => setTimeout(() => (dd.hidden = true), 150));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      hl = Math.max(0, Math.min(matches.length - 1, hl + (e.key === 'ArrowDown' ? 1 : -1)));
      dd.querySelectorAll('button').forEach((b, i) => b.classList.toggle('hl', i === hl));
      dd.children[hl]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && matches[hl]) {
      dd.hidden = true; onPick(matches[hl].id);
    }
  });
  dd.addEventListener('mousedown', (e) => {
    const b = e.target.closest('button[data-p]');
    if (b) { e.preventDefault(); dd.hidden = true; onPick(b.dataset.p); }
  });
}


// ---------------------------------------------------------------------------
// League Client (nur Desktop-App): füllt den Draft automatisch aus
// ---------------------------------------------------------------------------
function setupLcu() {
  if (!window.api || !window.api.enableLcu) return; // Browser darf nicht auf den Client zugreifen
  const box = $('#lcuBox');
  box.hidden = false;
  const toggle = $('#lcuToggle');
  toggle.checked = store.get('lcuOn', true);
  toggle.onchange = () => { store.set('lcuOn', toggle.checked); window.api.enableLcu(toggle.checked); };
  window.api.onLcuUpdate(onLcu);
  window.api.enableLcu(toggle.checked);
}

function onLcu(p) {
  const msg = {
    off: 'Aus',
    'no-client': 'Client nicht gefunden',
    connected: 'Verbunden – warte auf Champ-Select',
    'champ-select': 'Champ-Select erkannt – Draft wird automatisch ausgefüllt',
  };
  $('#lcuStatus').textContent = msg[p.status] || p.status;
  $('#lcuDot').className = 'dot' + (p.status === 'champ-select' ? ' on' : p.status === 'connected' ? ' wait' : '');
  if (p.status !== 'champ-select') return;
  const d = S.draft;
  const myLane = LCU_POS[p.myPosition];
  if (myLane) d.myLane = myLane;
  const allies = { top: null, jungle: null, mid: null, adc: null, support: null };
  const free = [];
  for (const a of p.allies || []) {
    const id = S.byKey[a.championId];
    if (!id) continue;
    const lane = LCU_POS[a.position];
    if (lane && !allies[lane]) allies[lane] = id; else free.push(id);
  }
  const mine = S.byKey[p.myChampionId];
  if (mine && d.myLane !== 'all') allies[d.myLane] = mine;
  // Picks ohne bekannte Position (z. B. Normal Draft) auf freie Plätze verteilen
  for (const id of free) { const lane = ROLES.map(([r]) => r).find((r) => !allies[r] && r !== d.myLane); if (lane) allies[lane] = id; }
  d.allies = allies;
  const enemies = (p.enemies || []).map((k) => S.byKey[k]).filter(Boolean);
  d.enemies = [0, 1, 2, 3, 4].map((i) => enemies[i] || null);
  renderDraft();
}

// ---------------------------------------------------------------------------
// Tooltips für Items / Runen / Zauber
// ---------------------------------------------------------------------------
function setupTooltip() {
  const tip = $('#tooltip');
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest('[data-item],[data-spell],[data-rune],[data-tip-title]');
    if (!el) { tip.hidden = true; return; }
    let html = '';
    if (el.dataset.item) {
      const it = S.itemsDe[el.dataset.item];
      html = `<b>${esc(it.name)}</b><div class="gold">${it.gold?.total ?? ''} Gold</div><div>${esc(strip(it.description)).replace(/\n/g, '<br>')}</div>`;
    } else if (el.dataset.spell) {
      const sp = S.spells[el.dataset.spell];
      html = `<b>${esc(sp.name)}</b><div>${esc(sp.description)}</div>`;
    } else if (el.dataset.rune) {
      const r = findRune(el.dataset.rune)?.rune;
      html = r ? `<b>${esc(r.name)}</b><div>${esc(strip(r.shortDesc))}</div>` : '';
    } else {
      html = `<b>${esc(el.dataset.tipTitle)}</b><div>Item im aktuellen Patch nicht gefunden.</div>`;
    }
    tip.innerHTML = html;
    tip.hidden = !html;
  });
  document.addEventListener('mousemove', (e) => {
    if (tip.hidden) return;
    const x = Math.min(e.clientX + 16, window.innerWidth - tip.offsetWidth - 8);
    const y = Math.min(e.clientY + 16, window.innerHeight - tip.offsetHeight - 8);
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
  });
}

init();
