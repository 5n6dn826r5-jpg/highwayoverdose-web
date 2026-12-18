// HIGHWAY OVERDOSE · Webshop für Diamanten (Deutsch und Englisch).
// Preise kommen aus dem Server-Katalog (Quelle: shop/katalog.json im Spiel-Repository). Gutschriften nur nach
// signierter Zahlungsbestätigung von Stripe – die Rückkehr von der Zahlungsseite allein schreibt nichts gut.
import { SHOP_FALLBACK } from './shop-katalog.js';

const de = document.documentElement.lang === 'de';
const tr = (d, e) => (de ? d : e);
const $ = (id) => document.getElementById(id);
const nf = (n) => Math.round(n).toLocaleString(tr('de-DE', 'en-GB'));
const eur = (c) => (c / 100).toLocaleString(tr('de-DE', 'en-IE'), { style: 'currency', currency: 'EUR' });
const P = project;   // aus project.js (veröffentlichbarer Schlüssel)
const XP = (l) => (l <= 10 ? 800 : l <= 30 ? 1000 : 1200);
const levelOf = (xp) => { let l = 0; while (l < 50 && xp >= XP(l + 1)) { xp -= XP(l + 1); l++; } return l; };
const uuid = () => crypto.randomUUID();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const GEM = '<img class="gem" src="shop/diamant.svg" alt="" aria-hidden="true" draggable="false">';
// Paketmotive (Vorlage Shop-Referenz): Zuordnung über die Katalog-ID, Farben in shop/pakete.css (.ho-starter …)
const MOTIFS = ['starter', 'turbo', 'nitro', 'overdrive', 'overdose'];
const motif = (p) => { const k = String(p.id || '').replace(/^dia_/, ''); return MOTIFS.includes(k) ? k : 'starter'; };
const ICO = {
  both: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="m5 5 6 7-6 7m9-14 6 7-6 7"/></svg>',
  lock: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><rect x="4" y="10" width="16" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2"/></svg>',
  close: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M5 5l14 14M5 19 19 5"/></svg>',
  driver: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M21 13c0-6-4-10-10-10C6 3 2 8 2 14l2 6 11 1 7-4-1-4Z"/><path d="M20 9h-8l-3 3 4 3h8M5 17l3 1"/></svg>',
  star: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/></svg>',
};
const scene = (k) => `<span class="ho-scene"><img src="shop/pakete/${k}.webp" draggable="false" alt=""><i></i></span>`;
const meter = (n) => `<span aria-hidden="true" class="ho-meter">${[1, 2, 3, 4, 5].map((i) => `<i${i <= n ? ' class="ho-full"' : ''}></i>`).join('')}</span>`;
const quantity = (n) => `<span class="ho-quantity"><img class="ho-gem" src="shop/diamant.svg" alt=""><strong>${nf(n)}</strong><span>${tr('Diamanten', 'Diamonds')}</span></span>`;
const coinStack = (h) => `<i class="coinStack h${h}" aria-hidden="true"><b></b><b></b><b></b></i>`;
const testMode = () => { try { if (new URLSearchParams(location.search).has('shoptest')) sessionStorage.setItem('ho.shopTest', '1'); return sessionStorage.getItem('ho.shopTest') === '1'; } catch { return false; } };

// ---------------------------------------------------------------- Server
async function call(path, body, token, signal) {
  const h = { apikey: P.key, 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  const r = await fetch(P.url + path, { method: 'POST', headers: h, body: JSON.stringify(body || {}), signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
  const t = await r.text();
  if (!r.ok) throw Object.assign(new Error('http'), { status: r.status, body: t });
  return t ? JSON.parse(t) : null;
}
const rpc = (fn, args, token) => call('/rest/v1/rpc/' + fn, args, token);

// ---------------------------------------------------------------- Zustand
const st = {
  cat: SHOP_FALLBACK, live: false, token: null, email: '', exp: 0, save: null, savedAt: null, wallet: null,
  tab: 'kaufen', pick: null, order: null, busy: false, ops: new Map(),
};
try {
  const q = new URLSearchParams(location.search);
  st.pick = q.get('paket') || sessionStorage.getItem('ho.shopPick');
  st.order = q.get('bestellung') || sessionStorage.getItem('ho.shopOrder');
  if (q.has('abbruch')) { st.cancelled = true; }
  if (st.pick) sessionStorage.setItem('ho.shopPick', st.pick);
} catch { /* privat */ }

const packs = () => st.cat.items.filter((i) => i.kind === 'diamonds');
const salesOpen = () => !!(st.cat.sales && (st.cat.sales.web || (st.cat.sales.test && testMode())));
const isTest = () => !!(st.cat.sales && !st.cat.sales.web && st.cat.sales.test);
function grantsPending(kind) {
  const applied = new Set((st.save && st.save.shop && st.save.shop.applied) || []);
  return ((st.wallet && st.wallet.grants) || []).filter((g) => g.kind === kind && !applied.has(g.id));
}
const coins = () => ((st.save && st.save.coins) || 0) + grantsPending('coins').reduce((a, g) => a + g.amount, 0);
const season = () => st.cat.season || { active: false };
function level() {
  const s = season(), pass = st.save && st.save.pass;
  let xp = pass && typeof pass.key === 'string' && pass.key.split('@')[0] === s.id ? Number(pass.xp) || 0 : 0;
  xp += grantsPending('pass_xp').filter((g) => g.season === s.id).reduce((a, g) => a + g.amount, 0);
  return levelOf(xp);
}
function skipCost(n) {
  const best = [0];
  for (let i = 1; i <= n; i++) { best[i] = null; for (const p of st.cat.skip) if (p.tiers <= i && best[i - p.tiers] != null && (best[i] == null || best[i - p.tiers] + p.diamonds < best[i])) best[i] = best[i - p.tiers] + p.diamonds; }
  return best[n];
}
function offers() {
  const lvl = level(), left = 50 - lvl;
  if (left <= 0 || !season().active) return { lvl, left, list: [] };
  const list = st.cat.skip.filter((p) => p.tiers <= left).map((p) => ({ tiers: p.tiers, cost: p.diamonds }));
  if (!list.some((o) => o.tiers === left)) { const c = skipCost(left); if (c != null) list.push({ tiers: left, cost: c, end: true }); }
  return { lvl, left, list };
}

// ---------------------------------------------------------------- Anzeige
const root = $('shop-app'), status = $('shop-status');
const note = (m, kind = '') => { status.className = 'shop-status ' + kind; status.textContent = m; };

/** günstigster Preis je Diamant unter den tatsächlich kaufbaren Paketen (nur wenn eindeutig) */
function bestValue() {
  if (!salesOpen()) return null;
  const ps = packs().filter((p) => p.web_price_cents > 0 && p.diamonds > 0);
  if (ps.length < 2) return null;
  const per = (p) => p.web_price_cents / p.diamonds, min = Math.min(...ps.map(per));
  const best = ps.filter((p) => per(p) === min);
  return best.length === 1 ? best[0].id : null;
}
function packsHTML() {
  const open = salesOpen(), signed = !!st.token, best = bestValue();
  const cards = packs().map((p, i) => {
    const k = motif(p), act = !open ? tr('Noch nicht freigeschaltet', 'Not available yet') : signed ? tr('Kaufen', 'Buy') : tr('Auswählen', 'Select');
    return `<button type="button" class="ho-card ho-${k}${st.pick === p.id ? ' ho-picked' : ''}" data-buy="${p.id}" ${open ? 'aria-haspopup="dialog"' : 'disabled'}
        aria-label="${esc(p.name)}, ${nf(p.diamonds)} ${tr('Diamanten', 'diamonds')}, ${eur(p.web_price_cents)} – ${act}">
      <span class="ho-inner"><span class="ho-cardhead"><span class="ho-title">${esc(p.name)}</span>${meter(Math.min(5, i + 1))}</span>${scene(k)}${quantity(p.diamonds)}
      <span class="ho-price"><span>${eur(p.web_price_cents)}</span>${open ? ICO.both : `<small>${act}</small>`}</span>
      ${best === p.id ? `<span class="ho-best">${tr('Bester Stückpreis', 'Best value per diamond')}</span>` : ''}</span></button>`;
  }).join('');
  return `<p class="dsub">${esc(root.dataset.lead || '')}</p><div class="ho-skin"><div class="ho-grid">${cards}</div></div>`;
}
function exchangeHTML() {
  const have = st.wallet ? st.wallet.diamonds : 0;
  return `<p class="dsub">${tr('Ausgabe aus deinem Diamanten-Guthaben – kein Echtgeld. Die Münzen erscheinen beim nächsten Öffnen des Spiels.', 'Spent from your diamond balance – no real money. The coins appear the next time you open the game.')}</p>
    <div class="drows">${st.cat.exchange.map((e, i) => `<button type="button" class="dsrow coins" data-ex="${e.id}" ${st.token ? '' : 'disabled'}>
      ${coinStack(i + 1)}<span class="dsl">${nf(e.coins)} ${tr('Münzen', 'coins')}<small>${have >= e.diamonds ? tr('Tauschen', 'Exchange') : tr('Ansehen', 'View')}</small></span>
      <span class="dcost">${GEM}${nf(e.diamonds)}</span></button>`).join('')}</div>`;
}
function passHTML() {
  const o = offers();
  const when = st.savedAt ? new Date(st.savedAt).toLocaleString(tr('de-DE', 'en-GB'), { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const head = `<p class="dsub">${tr('Ausgabe aus deinem Diamanten-Guthaben – kein Echtgeld.', 'Spent from your diamond balance – no real money.')} ${st.token ? tr(`Stufe ${o.lvl} von 50 laut deiner letzten Spielsicherung${when ? ' (' + when + ')' : ''}.`, `Tier ${o.lvl} of 50 according to your last game save${when ? ' (' + when + ')' : ''}.`) : ''}</p>`;
  if (!season().active) return head + `<p class="dnote">${tr('Gerade läuft keine Saison. Stufen können nicht gekauft werden.', 'No season is running. Tiers cannot be bought right now.')}</p>`;
  if (st.token && o.left <= 0) return head + `<p class="dnote">${tr('Du hast die letzte Stufe erreicht.', 'You have reached the last tier.')}</p>`;
  const list = st.token ? o.list : st.cat.skip.map((p) => ({ tiers: p.tiers, cost: p.diamonds }));
  const pi = premium(), has = st.save && st.save.pass && st.save.pass.premium === season().id;
  const prem = !pi ? '' : has
    ? `<div class="dsrow premium done"><i class="dico">${ICO.star}</i><span class="dsl">${tr('Premium-Pass', 'Premium Pass')}<small>${tr('Schon freigeschaltet', 'Already unlocked')}</small></span></div>`
    : `<button type="button" class="dsrow premium" data-prem ${st.token ? '' : 'disabled'}><i class="dico">${ICO.star}</i><span class="dsl">${tr('Premium-Pass', 'Premium Pass')}<small>${tr('Diese Saison', 'This season')}</small></span><span class="dcost">${GEM}${nf(pi.dia_price)}</span></button>`;
  return head + '<div class="drows">' + prem + list.map((x) => `<button type="button" class="dsrow steps" data-skip="${x.tiers}" data-cost="${x.cost}" ${st.token ? '' : 'disabled'}>
      <i class="dico" aria-hidden="true">${x.end ? '»' : `+${x.tiers}`}</i><span class="dsl">${x.end ? tr('Bis zum Ende', 'To the end') : `${x.tiers} ${x.tiers === 1 ? tr('Stufe', 'tier') : tr('Stufen', 'tiers')}`}<small>${st.token ? `${tr('Stufe', 'Tier')} ${o.lvl} → ${o.lvl + x.tiers}` : '&nbsp;'}</small></span>
      <span class="dcost">${GEM}${nf(x.cost)}</span></button>`).join('') + '</div>'
    + `<p class="dfine">${tr('Premium-Belohnungen gibt es nur mit dem Premium-Pass. Ein Stufenkauf schaltet ihn nicht frei.', 'Premium rewards require the Premium Pass. Buying tiers does not unlock it.')}</p>`;
}
const premium = () => st.cat.items.find((i) => i.kind === 'premium' && i.dia_price != null) || null;
function confirmPremium() {
  const pi = premium(); if (!pi) return;
  const have = st.wallet ? st.wallet.diamonds : 0, cost = pi.dia_price, p = (st.save && st.save.profile) || {};
  if (have < cost) { ask(`<h2>${tr('Premium-Pass', 'Premium Pass')}</h2>` + shortHTML(cost), '', null, 'premium'); bindShort(); return; }
  ask(`<h2>${tr('Premium-Pass', 'Premium Pass')}</h2><dl>${row(tr('Saison', 'Season'), esc(season().id || ''))}${row(tr('Preis', 'Price'), `${nf(cost)} ${tr('Diamanten', 'diamonds')}`)}${row(tr('Diamanten danach', 'Diamonds after'), nf(have - cost))}</dl>
    <p class="dfine">${tr('Schaltet die Premium-Reihe der laufenden Saison frei. Für', 'Unlocks the premium track of the current season. For')} <strong>${esc(p.name || st.email)}</strong>.</p>`,
  `${GEM} ${tr(`${nf(cost)} Diamanten ausgeben`, `Spend ${nf(cost)} diamonds`)}`,
  async (box) => {
    if (!p.pid || !p.token) { box.textContent = tr('Dein Online-Profil fehlt noch. Öffne einmal das Spiel mit diesem Konto.', 'Your online profile is missing. Open the game once with this account.'); return; }
    const r = await spend(`prem:${season().id}:${cost}`, 'autobahn_shop_premium', { p_player: p.pid, p_secret: p.token, p_season: season().id, p_cost: cost }, box);
    if (r) { dlg.close(); if (st.save && st.save.pass) st.save.pass.premium = season().id; note(tr('Premium-Pass freigeschaltet.', 'Premium Pass unlocked.'), 'ok'); render(); }
  }, 'premium');
}
function accountHTML() {
  if (!st.token) return '';
  const name = st.save && st.save.profile && st.save.profile.name, id = st.save && st.save.profile && st.save.profile.driverId;
  const pend = ((st.wallet && st.wallet.orders) || []).filter((o) => o.status === 'pending');
  return `<section class="driver" aria-label="${tr('Spielkonto', 'Game account')}">
      <div class="driverline"><p class="who"><span class="sr">${tr('Angemeldet als', 'Signed in as')} </span><strong>${esc(name || st.email)}</strong>${/^[1-9][0-9]{7}$/.test(id || '') ? `<span aria-hidden="true"> / </span><span class="sr">${tr('Fahrer-ID', 'Driver ID')} </span>#${id}` : ''}</p>
        <button type="button" class="link" id="shop-signout">${tr('Abmelden', 'Sign out')}</button></div>
      <div class="balance"><span class="gems">${GEM}<b>${st.wallet ? nf(st.wallet.diamonds) : '–'}</b> ${tr('Diamanten', 'Diamonds')}<button type="button" class="plus" data-dt="kaufen" aria-label="${tr('Diamanten kaufen', 'Buy diamonds')}">+</button></span>
        <span class="cash"><b>${nf(coins())}</b> ${tr('Münzen', 'Coins')}</span></div>
      ${pend.length ? `<p class="dnote">${tr('Zahlung wird geprüft', 'Payment is being verified')} (${pend.length}). <button type="button" class="link" data-check>${tr('Status prüfen', 'Check status')}</button></p>` : ''}</section>`;
}
function render() {
  $('shop-account').innerHTML = accountHTML();
  $('shop-login').hidden = !!st.token;
  root.querySelectorAll('[data-dt]').forEach((b) => { const on = b.dataset.dt === st.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  $('shop-body').innerHTML = st.tab === 'kaufen' ? packsHTML() + `<p class="dfine">${tr('Diamanten verfallen nicht, auch nicht beim Saisonwechsel. Keine Auszahlung, kein Rücktausch, kein Handel zwischen Spielern. Preise inklusive gesetzlicher Steuern, falls anfallend.', 'Diamonds never expire, not even when a season ends. No payout, no exchange back and no trading between players. Prices include applicable taxes.')}</p>`
    : st.tab === 'tauschen' ? exchangeHTML() : passHTML();
  $('shop-test').hidden = !(isTest() && salesOpen());
  const so = $('shop-signout'); if (so) so.onclick = signOut;
  const pl = $('shop-account').querySelector('[data-dt]'); if (pl) pl.onclick = () => { st.tab = 'kaufen'; render(); };
  const ck = root.querySelector('[data-check]'); if (ck) ck.onclick = () => pollOrders(true);
}

// ---------------------------------------------------------------- Dialog (Vorschau vor jeder Buchung)
const dlg = $('shop-dialog');
function ask(html, okText, onOk, kind = 'steps') {
  const pkg = kind.startsWith('pkg:');
  dlg.className = pkg ? `shop-dialog ho-skin ho-dialog ho-${kind.slice(4)}` : `shop-dialog sconf ${kind}`;
  dlg.querySelector('.dlg-body').innerHTML = html + '<p class="dlg-err" role="status"></p>';
  dlg.querySelector('.dlg-act').classList.toggle('ho-foot', pkg);
  dlg.querySelector('[data-close]').classList.toggle('ho-cancel', pkg);
  const ok = dlg.querySelector('[data-ok]');
  ok.classList.toggle('ho-continue', pkg);
  ok.hidden = !okText; ok.disabled = false; ok.innerHTML = okText || '';
  ok.onclick = async () => {
    if (st.busy) return;
    st.busy = true; ok.disabled = true;
    try { await onOk(dlg.querySelector('.dlg-err')); } finally { st.busy = false; ok.disabled = false; }
  };
  if (!dlg.open) dlg.showModal();
}
dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
const row = (a, b) => `<dt>${a}</dt><dd>${b}</dd>`;
function errText(r) {
  return ({ funds: tr(`Dir fehlen ${nf(r.missing || 0)} Diamanten.`, `You are ${nf(r.missing || 0)} diamonds short.`),
    changed: tr('Preis oder Angebot hat sich geändert. Es wurde nichts gebucht – bitte neu prüfen.', 'Price or offer changed. Nothing was charged – please review again.'),
    season: tr('Die Saison hat gewechselt oder ist beendet. Es wurde nichts gebucht.', 'The season changed or ended. Nothing was charged.'),
    range: tr('So viele Stufen sind nicht mehr übrig. Es wurde nichts gebucht.', 'Not that many tiers are left. Nothing was charged.'),
    max: tr('Du hast die letzte Stufe schon erreicht.', 'You have already reached the last tier.'),
    closed: tr('Der Verkauf ist noch nicht freigeschaltet.', 'Sales are not enabled yet.'),
    owned: tr('Du hast den Premium-Pass schon.', 'You already have the Premium Pass.'),
    player: tr('Dein Online-Profil passt nicht. Öffne einmal das Spiel mit diesem Konto.', 'Your online profile does not match. Open the game once with this account.'),
    profil: tr('Dein Fahrerprofil ist noch nicht online. Öffne einmal das Spiel mit diesem Konto und leg einen Namen fest. Es wurde nichts gebucht.', 'Your driver profile is not online yet. Open the game once with this account and choose a name. Nothing was charged.'),
    auth: tr('Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.', 'Your session expired. Please sign in again.') })[r.err]
    || tr('Das hat nicht geklappt. Es wurde nichts gebucht.', 'That did not work. Nothing was charged.');
}
function shortHTML(cost) {
  const have = st.wallet ? st.wallet.diamonds : 0;
  return `<dl>${row(tr('Kosten', 'Cost'), `${nf(cost)} ${tr('Diamanten', 'diamonds')}`)}${row(tr('Guthaben', 'Balance'), `${nf(have)} ${tr('Diamanten', 'diamonds')}`)}</dl><p><strong>${tr('Dir fehlen', 'You are short')} ${nf(cost - have)} ${tr('Diamanten', 'diamonds')}.</strong></p>
    <p><button type="button" class="topacks" data-topacks>${tr('Zu den Diamant-Paketen', 'See diamond packs')}</button></p>`;
}
function bindShort() { const t = dlg.querySelector('[data-topacks]'); if (t) t.onclick = () => { dlg.close(); st.tab = 'kaufen'; render(); }; }

async function spend(key, fn, args, errBox) {
  if (!alive()) { errBox.textContent = errText({ err: 'auth' }); return null; }
  const op = st.ops.get(key) || uuid(); st.ops.set(key, op);
  let r;
  try { r = await rpc(fn, { p_op: op, ...args }, st.token); } catch { errBox.textContent = tr('Keine Verbindung. Es wurde nichts gebucht.', 'No connection. Nothing was charged.'); return null; }
  st.ops.delete(key);
  if (!r || !r.ok) { errBox.textContent = errText(r || {}); if (r && ['changed', 'season', 'range', 'max'].includes(r.err)) await loadCatalog(); return null; }
  await loadWallet();
  return r;
}
function confirmExchange(e) {
  const have = st.wallet ? st.wallet.diamonds : 0;
  if (have < e.diamonds) { ask(`<h2>${tr('Münzen tauschen', 'Exchange for coins')}</h2>` + shortHTML(e.diamonds), '', null, 'coins'); bindShort(); return; }
  ask(`<h2>${tr('Münzen tauschen', 'Exchange for coins')}</h2><dl>${row(tr('Du bekommst', 'You get'), `${nf(e.coins)} ${tr('Münzen', 'coins')}`)}${row(tr('Kosten', 'Cost'), `${nf(e.diamonds)} ${tr('Diamanten', 'diamonds')}`)}${row(tr('Diamanten danach', 'Diamonds after'), nf(have - e.diamonds))}</dl>
    <p class="dfine">${tr('Für', 'For')} <strong>${esc((st.save && st.save.profile && st.save.profile.name) || st.email)}</strong>. ${tr('Kein Rücktausch.', 'No exchange back.')}</p>`,
  `${GEM} ${tr(`${nf(e.diamonds)} Diamanten tauschen`, `Exchange ${nf(e.diamonds)} diamonds`)}`,
  async (box) => { const r = await spend(`ex:${e.id}:${e.diamonds}`, 'autobahn_shop_exchange', { p_id: e.id, p_cost: e.diamonds }, box); if (r) { dlg.close(); note(tr(`${nf(e.coins)} Münzen gebucht. Sie erscheinen beim nächsten Öffnen des Spiels.`, `${nf(e.coins)} coins booked. They appear the next time you open the game.`), 'ok'); render(); } }, 'coins');
}
function confirmSkip(tiers, cost) {
  const lvl = level(), have = st.wallet ? st.wallet.diamonds : 0;
  if (have < cost) { ask(`<h2>${tr('Stufen überspringen', 'Skip tiers')}</h2><p>${tr('Stufe', 'Tier')} ${lvl} → ${lvl + tiers}</p>` + shortHTML(cost), '', null, 'steps'); bindShort(); return; }
  ask(`<h2>${tr('Stufen überspringen', 'Skip tiers')}</h2><dl>${row(tr('Aktuelle Stufe', 'Current tier'), lvl)}${row(tr('Zielstufe', 'Target tier'), lvl + tiers)}${row(tr('Preis', 'Price'), `${nf(cost)} ${tr('Diamanten', 'diamonds')}`)}${row(tr('Diamanten danach', 'Diamonds after'), nf(have - cost))}</dl>
    <p class="dfine">${tr(`Die Belohnungen der Stufen ${lvl + 1}–${lvl + tiers} kannst du danach im Spiel abholen (Premium nur mit Premium-Pass). Für`, `Rewards for tiers ${lvl + 1}–${lvl + tiers} can then be claimed in the game (premium only with the Premium Pass). For`)} <strong>${esc((st.save && st.save.profile && st.save.profile.name) || st.email)}</strong>.</p>`,
  `${GEM} ${tr(`${nf(cost)} Diamanten ausgeben`, `Spend ${nf(cost)} diamonds`)}`,
  async (box) => {
    const r = await spend(`skip:${season().id}:${lvl}:${tiers}:${cost}`, 'autobahn_shop_skip', { p_tiers: tiers, p_cost: cost, p_season: season().id, p_level: lvl }, box);
    if (r) { dlg.close(); note(tr(`Stufe ${lvl + tiers} gebucht. Hol dir die Belohnungen im Spiel ab.`, `Tier ${lvl + tiers} booked. Claim the rewards in the game.`), 'ok'); render(); }
  });
}
function confirmBuy(p) {
  st.pick = p.id; try { sessionStorage.setItem('ho.shopPick', p.id); } catch { /* egal */ }
  if (!st.token) { render(); note(tr(`${p.name} ausgewählt. Melde dich mit deinem Spielkonto an, um zu kaufen.`, `${p.name} selected. Sign in with your game account to buy.`)); $('email').focus(); return; }
  const k = motif(p), who = esc((st.save && st.save.profile && st.save.profile.name) || st.email);
  ask(`<div class="ho-detail"><div class="ho-top"><span class="ho-kicker"><i></i>${tr('Diamantpaket', 'Diamond pack')}</span><button type="button" class="ho-close" data-x aria-label="${tr('Schließen', 'Close')}">${ICO.close}</button></div>
    <div class="ho-current"><h2 id="ho-name">${esc(p.name)}</h2>${scene(k)}${quantity(p.diamonds)}</div>
    <div class="ho-check"><span class="ho-recipient"><span class="ho-id">${ICO.driver}</span><span><small>${tr('Fahrer', 'Driver')}</small><b class="ho-user">${who}</b></span></span>
      <span class="ho-total"><small>${tr('Gesamtpreis', 'Total')}</small><b>${eur(p.web_price_cents)}</b></span></div>
    <div class="ho-fine"><p class="dmoney">${tr('Kauf mit echtem Geld über Stripe', 'Real-money purchase via Stripe')}${isTest() ? ` · <strong>${tr('Testmodus, keine echte Zahlung', 'Test mode, no real payment')}</strong>` : ''}</p>
    <p class="dfine">${tr('Die Diamanten werden nach der Zahlungsbestätigung sofort deinem Spielkonto gutgeschrieben. Mit dem Kauf stimmst du zu, dass die Leistung sofort erbracht wird; dein Widerrufsrecht erlischt damit.', 'The diamonds are added to your game account as soon as the payment is confirmed. By buying you agree to immediate delivery; your right of withdrawal then expires.')}</p></div></div>`,
  `${ICO.lock}<span>${tr('Weiter zur Zahlung', 'Continue to payment')}</span>${ICO.both}`,
  async (box) => {
    if (!alive()) { box.textContent = errText({ err: 'auth' }); return; }
    try {
      const r = await call('/functions/v1/shop-checkout', { item: p.id, lang: de ? 'de' : 'en' }, st.token);
      if (r && r.url && /^https:\/\/checkout\.stripe\.com\//.test(r.url)) { sessionStorage.setItem('ho.shopOrder', r.order); location.href = r.url; return; }
      box.textContent = errText(r || {});
    } catch (e) { let b = {}; try { b = JSON.parse(e.body); } catch { /* leer */ } box.textContent = errText(b); }
  }, `pkg:${k}`);
  const x = dlg.querySelector('[data-x]'); if (x) x.onclick = () => dlg.close();
}

// ---------------------------------------------------------------- Laden, Anmeldung, Status
async function loadCatalog() { try { const c = await rpc('autobahn_shop_catalog', {}); if (c && c.items) { st.cat = c; st.live = true; } } catch { /* Kopie */ } render(); }
async function loadWallet() { if (!alive()) return; try { st.wallet = await rpc('autobahn_shop_state', {}, st.token); } catch { /* still */ } render(); }
const alive = () => st.token && Date.now() < st.exp;
async function pollOrders(manual) {
  if (!alive() || !st.order) return;
  let tries = manual ? 1 : 40;
  while (tries-- > 0 && alive()) {
    let r; try { r = await rpc('autobahn_order_status', { p_order: st.order }, st.token); } catch { break; }
    if (!r || !r.ok) break;
    if (r.status === 'paid') { note(tr(`Zahlung bestätigt: ${nf(r.diamonds)} Diamanten gutgeschrieben${r.test ? ' (Testmodus)' : ''}.`, `Payment confirmed: ${nf(r.diamonds)} diamonds added${r.test ? ' (test mode)' : ''}.`), 'ok'); st.order = null; sessionStorage.removeItem('ho.shopOrder'); await loadWallet(); return; }
    if (r.status === 'canceled' || r.status === 'failed') { note(tr('Die Zahlung wurde nicht abgeschlossen. Es wurde nichts abgebucht und nichts gutgeschrieben.', 'The payment was not completed. Nothing was charged or added.'), 'warn'); st.order = null; sessionStorage.removeItem('ho.shopOrder'); return; }
    note(tr('Zahlung wird geprüft … Du musst nicht noch einmal bezahlen.', 'Payment is being verified … You do not need to pay again.'));
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  await loadWallet();
}
function signOut() {
  if (st.token) fetch(P.url + '/auth/v1/logout?scope=local', { method: 'POST', headers: { apikey: P.key, Authorization: 'Bearer ' + st.token }, keepalive: true }).catch(() => {});
  Object.assign(st, { token: null, email: '', exp: 0, save: null, wallet: null });
  note(tr('Du bist abgemeldet.', 'You are signed out.')); render();
}
$('shop-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('email').value.trim(), pw = $('password');
  const fs = e.target.querySelector('fieldset'); fs.disabled = true;
  note(tr('Anmeldung wird geprüft …', 'Checking sign-in …'));
  try {
    const a = await call('/auth/v1/token?grant_type=password', { email, password: pw.value });
    pw.value = '';
    if (!a || !a.access_token || !a.user || String(a.user.email).toLowerCase() !== email.toLowerCase()) throw new Error('identity');
    st.token = a.access_token; st.email = email; st.exp = Date.now() + Math.min(900000, (a.expires_in || 900) * 1000);
    const g = await rpc('autobahn_account_get', {}, st.token);
    st.save = g && g.save; st.savedAt = g && g.at;
    note(st.save ? '' : tr('Noch kein Cloud-Spielstand. Öffne das Spiel einmal mit diesem Konto.', 'No cloud save yet. Open the game once with this account.'));
    await loadWallet();
    if (st.order) pollOrders(false);
    else if (st.pick) { const p = packs().find((x) => x.id === st.pick); if (p && salesOpen()) confirmBuy(p); }
  } catch (err) {
    pw.value = '';
    note(err.status === 429 ? tr('Zu viele Versuche. Bitte warte etwas.', 'Too many attempts. Please wait a moment.') : tr('Anmeldung fehlgeschlagen. Prüfe E-Mail, Passwort und die Bestätigung deiner E-Mail-Adresse.', 'Could not sign in. Check your email, password and email verification.'), 'warn');
  } finally { fs.disabled = false; }
});
root.querySelectorAll('[data-dt]').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.dt; render(); }));
$('shop-body').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.buy) confirmBuy(packs().find((p) => p.id === b.dataset.buy));
  else if (b.dataset.ex) confirmExchange(st.cat.exchange.find((x) => x.id === b.dataset.ex));
  else if (b.hasAttribute('data-prem')) confirmPremium();
  else if (b.dataset.skip) confirmSkip(Number(b.dataset.skip), Number(b.dataset.cost));
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && alive()) { loadWallet(); if (st.order) pollOrders(false); } });
setInterval(() => { if (st.token && !alive()) { Object.assign(st, { token: null, save: null, wallet: null }); note(tr('Sitzung abgelaufen. Melde dich erneut an.', 'Session expired. Please sign in again.')); render(); } }, 15000);
if (st.order) note(st.cancelled ? tr('Zahlung abgebrochen. Es wurde nichts abgebucht.', 'Payment cancelled. Nothing was charged.')
  : tr('Melde dich an, um den Status deiner Zahlung zu sehen. Du musst nicht noch einmal bezahlen.', 'Sign in to see the status of your payment. You do not need to pay again.'));
if (st.cancelled) { st.order = null; try { sessionStorage.removeItem('ho.shopOrder'); } catch { /* egal */ } }
render();
loadCatalog();
