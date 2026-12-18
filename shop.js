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
const GEM = '<svg class="gem" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12l4 6-10 12L2 9z" fill="#7FDBFF"/><path d="M2 9h20L12 21z" fill="#3FB8E8"/><path d="M6 3l3 6h6l3-6z" fill="#C9F1FF"/><path d="M9 9l3 12 3-12z" fill="#5CCBF2"/></svg>';
const STACKS = [[[0, 0]], [[-9, 4], [8, 0]], [[-11, 6], [0, -2], [11, 6]], [[-12, 8], [0, 6], [12, 8], [-6, -4], [6, -5]],
  [[-15, 10], [-5, 9], [5, 10], [15, 9], [-10, -1], [0, -2], [10, -1], [0, -12]]];
const stack = (i) => `<span class="dstack l${i + 1}">${STACKS[i].map(() => `<i>${GEM}</i>`).join('')}</span>`;   // Lage der Steine: site.css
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

function packsHTML() {
  const open = salesOpen(), signed = !!st.token;
  return packs().map((p, i) => `<article class="dpack${st.pick === p.id ? ' picked' : ''}">
      ${stack(i)}
      <div class="dpi"><h3>${esc(p.name)}</h3><p>${nf(p.diamonds)} ${tr('Diamanten', 'diamonds')}</p></div>
      <div class="dpb"><strong>${eur(p.web_price_cents)}</strong>
        <button type="button" class="dbtn money" data-buy="${p.id}" ${open ? '' : 'disabled'}>${!open ? tr('Noch nicht freigeschaltet', 'Not available yet') : signed ? tr('Kaufen', 'Buy') : tr('Auswählen', 'Select')}</button></div>
    </article>`).join('');
}
function exchangeHTML() {
  const have = st.wallet ? st.wallet.diamonds : 0;
  return `<p class="dsub">${tr('Ausgabe aus deinem Diamanten-Guthaben – kein Echtgeld. Die Münzen erscheinen beim nächsten Öffnen des Spiels.', 'Spent from your diamond balance – no real money. The coins appear the next time you open the game.')}</p>
    ${st.cat.exchange.map((e) => `<div class="dex"><span>${GEM}<b>${nf(e.diamonds)}</b></span><span class="arrow">→</span><span><b>${nf(e.coins)}</b> ${tr('Münzen', 'coins')}</span>
      <button type="button" class="dbtn" data-ex="${e.id}" ${st.token ? '' : 'disabled'}>${have >= e.diamonds ? tr('Tauschen', 'Exchange') : tr('Ansehen', 'View')}</button></div>`).join('')}`;
}
function passHTML() {
  const o = offers();
  const when = st.savedAt ? new Date(st.savedAt).toLocaleString(tr('de-DE', 'en-GB'), { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const head = `<p class="dsub">${tr('Ausgabe aus deinem Diamanten-Guthaben – kein Echtgeld.', 'Spent from your diamond balance – no real money.')} ${st.token ? tr(`Stufe ${o.lvl} von 50 laut deiner letzten Spielsicherung${when ? ' (' + when + ')' : ''}.`, `Tier ${o.lvl} of 50 according to your last game save${when ? ' (' + when + ')' : ''}.`) : ''}</p>`;
  if (!season().active) return head + `<p class="dnote">${tr('Gerade läuft keine Saison. Stufen können nicht gekauft werden.', 'No season is running. Tiers cannot be bought right now.')}</p>`;
  if (st.token && o.left <= 0) return head + `<p class="dnote">${tr('Du hast die letzte Stufe erreicht.', 'You have reached the last tier.')}</p>`;
  const list = st.token ? o.list : st.cat.skip.map((p) => ({ tiers: p.tiers, cost: p.diamonds }));
  const pi = premium(), has = st.save && st.save.pass && st.save.pass.premium === season().id;
  const prem = pi ? `<div class="dex dprem"><span><b>${tr('Premium-Pass', 'Premium Pass')}</b></span><span class="muted">${has ? tr('Schon freigeschaltet', 'Already unlocked') : tr('Diese Saison', 'This season')}</span><span></span>
    ${has ? '' : `<button type="button" class="dbtn" data-prem ${st.token ? '' : 'disabled'}>${GEM} ${nf(pi.dia_price)}</button>`}</div>` : '';
  return head + prem + list.map((x) => `<div class="dex"><span><b>${x.end ? tr('Bis zum Ende', 'To the end') : `${x.tiers} ${x.tiers === 1 ? tr('Stufe', 'tier') : tr('Stufen', 'tiers')}`}</b></span>
      <span class="muted">${st.token ? `${tr('Stufe', 'Tier')} ${o.lvl} → ${o.lvl + x.tiers}` : ''}</span><span></span>
      <button type="button" class="dbtn" data-skip="${x.tiers}" data-cost="${x.cost}" ${st.token ? '' : 'disabled'}>${GEM} ${nf(x.cost)}</button></div>`).join('')
    + `<p class="dfine">${tr('Premium-Belohnungen gibt es nur mit dem Premium-Pass. Ein Stufenkauf schaltet ihn nicht frei.', 'Premium rewards require the Premium Pass. Buying tiers does not unlock it.')}</p>`;
}
const premium = () => st.cat.items.find((i) => i.kind === 'premium' && i.dia_price != null) || null;
function confirmPremium() {
  const pi = premium(); if (!pi) return;
  const have = st.wallet ? st.wallet.diamonds : 0, cost = pi.dia_price, p = (st.save && st.save.profile) || {};
  if (have < cost) { ask(`<h2>${tr('Premium-Pass', 'Premium Pass')}</h2>` + shortHTML(cost), '', null); bindShort(); return; }
  ask(`<h2>${tr('Premium-Pass', 'Premium Pass')}</h2><dl>${row(tr('Saison', 'Season'), esc(season().id || ''))}${row(tr('Preis', 'Price'), `${nf(cost)} ${tr('Diamanten', 'diamonds')}`)}${row(tr('Diamanten danach', 'Diamonds after'), nf(have - cost))}</dl>
    <p class="dfine">${tr('Schaltet die Premium-Reihe der laufenden Saison frei. Für', 'Unlocks the premium track of the current season. For')} <strong>${esc(p.name || st.email)}</strong>.</p>`,
  `${GEM} ${tr(`${nf(cost)} Diamanten ausgeben`, `Spend ${nf(cost)} diamonds`)}`,
  async (box) => {
    if (!p.pid || !p.token) { box.textContent = tr('Dein Online-Profil fehlt noch. Öffne einmal das Spiel mit diesem Konto.', 'Your online profile is missing. Open the game once with this account.'); return; }
    const r = await spend(`prem:${season().id}:${cost}`, 'autobahn_shop_premium', { p_player: p.pid, p_secret: p.token, p_season: season().id, p_cost: cost }, box);
    if (r) { dlg.close(); if (st.save && st.save.pass) st.save.pass.premium = season().id; note(tr('Premium-Pass freigeschaltet.', 'Premium Pass unlocked.'), 'ok'); render(); }
  });
}
function accountHTML() {
  if (!st.token) return '';
  const name = st.save && st.save.profile && st.save.profile.name, id = st.save && st.save.profile && st.save.profile.driverId;
  const pend = ((st.wallet && st.wallet.orders) || []).filter((o) => o.status === 'pending');
  return `<div class="dacc">
      <p class="who">${tr('Angemeldet als', 'Signed in as')} <strong>${esc(name || st.email)}</strong>${/^[1-9][0-9]{7}$/.test(id || '') ? ` · ${tr('Fahrer-ID', 'Driver ID')} ${id}` : ''}</p>
      <div class="dbal">${GEM}<b>${st.wallet ? nf(st.wallet.diamonds) : '–'}</b><span>${tr('Diamanten', 'diamonds')}</span>
        <span class="coins"><b>${nf(coins())}</b> ${tr('Münzen', 'coins')}</span></div>
      ${pend.length ? `<p class="dnote">${tr('Zahlung wird geprüft', 'Payment is being verified')} (${pend.length}). <button type="button" class="link" data-check>${tr('Status prüfen', 'Check status')}</button></p>` : ''}
      <button type="button" class="link" id="shop-signout">${tr('Abmelden', 'Sign out')}</button></div>`;
}
function render() {
  $('shop-account').innerHTML = accountHTML();
  $('shop-login').hidden = !!st.token;
  root.querySelectorAll('[data-dt]').forEach((b) => { const on = b.dataset.dt === st.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  $('shop-body').innerHTML = st.tab === 'kaufen' ? packsHTML() + `<p class="dfine">${tr('Diamanten verfallen nicht, auch nicht beim Saisonwechsel. Keine Auszahlung, kein Rücktausch, kein Handel zwischen Spielern. Preise inklusive gesetzlicher Steuern, falls anfallend.', 'Diamonds never expire, not even when a season ends. No payout, no exchange back and no trading between players. Prices include applicable taxes.')}</p>`
    : st.tab === 'tauschen' ? exchangeHTML() : passHTML();
  $('shop-test').hidden = !(isTest() && salesOpen());
  const so = $('shop-signout'); if (so) so.onclick = signOut;
  const ck = root.querySelector('[data-check]'); if (ck) ck.onclick = () => pollOrders(true);
}

// ---------------------------------------------------------------- Dialog (Vorschau vor jeder Buchung)
const dlg = $('shop-dialog');
function ask(html, okText, onOk) {
  dlg.querySelector('.dlg-body').innerHTML = html + '<p class="dlg-err" role="status"></p>';
  const ok = dlg.querySelector('[data-ok]');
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
    auth: tr('Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.', 'Your session expired. Please sign in again.') })[r.err]
    || tr('Das hat nicht geklappt. Es wurde nichts gebucht.', 'That did not work. Nothing was charged.');
}
function shortHTML(cost) {
  const have = st.wallet ? st.wallet.diamonds : 0;
  return `<p>${tr('Kosten', 'Cost')}: ${nf(cost)} · ${tr('Guthaben', 'Balance')}: ${nf(have)}</p><p><strong>${tr('Dir fehlen', 'You are short')} ${nf(cost - have)} ${tr('Diamanten', 'diamonds')}.</strong></p>
    <p><button type="button" class="link" data-topacks>${tr('Zu den Diamant-Paketen', 'See diamond packs')}</button></p>`;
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
  if (have < e.diamonds) { ask(`<h2>${tr('Münzen tauschen', 'Exchange for coins')}</h2>` + shortHTML(e.diamonds), '', null); bindShort(); return; }
  ask(`<h2>${tr('Münzen tauschen', 'Exchange for coins')}</h2><dl>${row(tr('Du bekommst', 'You get'), `${nf(e.coins)} ${tr('Münzen', 'coins')}`)}${row(tr('Kosten', 'Cost'), `${nf(e.diamonds)} ${tr('Diamanten', 'diamonds')}`)}${row(tr('Diamanten danach', 'Diamonds after'), nf(have - e.diamonds))}</dl>
    <p class="dfine">${tr('Für', 'For')} <strong>${esc((st.save && st.save.profile && st.save.profile.name) || st.email)}</strong>. ${tr('Kein Rücktausch.', 'No exchange back.')}</p>`,
  `${GEM} ${tr(`${nf(e.diamonds)} Diamanten tauschen`, `Exchange ${nf(e.diamonds)} diamonds`)}`,
  async (box) => { const r = await spend(`ex:${e.id}:${e.diamonds}`, 'autobahn_shop_exchange', { p_id: e.id, p_cost: e.diamonds }, box); if (r) { dlg.close(); note(tr(`${nf(e.coins)} Münzen gebucht. Sie erscheinen beim nächsten Öffnen des Spiels.`, `${nf(e.coins)} coins booked. They appear the next time you open the game.`), 'ok'); render(); } });
}
function confirmSkip(tiers, cost) {
  const lvl = level(), have = st.wallet ? st.wallet.diamonds : 0;
  if (have < cost) { ask(`<h2>${tr('Stufen überspringen', 'Skip tiers')}</h2><p>${tr('Stufe', 'Tier')} ${lvl} → ${lvl + tiers}</p>` + shortHTML(cost), '', null); bindShort(); return; }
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
  ask(`<h2>${esc(p.name)} ${tr('kaufen', '')}</h2><dl>${row(tr('Paket', 'Pack'), `${nf(p.diamonds)} ${tr('Diamanten', 'diamonds')}`)}${row(tr('Preis', 'Price'), eur(p.web_price_cents))}${row(tr('Für', 'For'), esc((st.save && st.save.profile && st.save.profile.name) || st.email))}</dl>
    <p class="dmoney">${tr('Kauf mit echtem Geld über Stripe', 'Real-money purchase via Stripe')}${isTest() ? ` · <strong>${tr('Testmodus, keine echte Zahlung', 'Test mode, no real payment')}</strong>` : ''}</p>
    <p class="dfine">${tr('Die Diamanten werden nach der Zahlungsbestätigung sofort deinem Spielkonto gutgeschrieben. Mit dem Kauf stimmst du zu, dass die Leistung sofort erbracht wird; dein Widerrufsrecht erlischt damit.', 'The diamonds are added to your game account as soon as the payment is confirmed. By buying you agree to immediate delivery; your right of withdrawal then expires.')}</p>`,
  tr('Weiter zur Zahlung', 'Continue to payment'),
  async (box) => {
    if (!alive()) { box.textContent = errText({ err: 'auth' }); return; }
    try {
      const r = await call('/functions/v1/shop-checkout', { item: p.id, lang: de ? 'de' : 'en' }, st.token);
      if (r && r.url && /^https:\/\/checkout\.stripe\.com\//.test(r.url)) { sessionStorage.setItem('ho.shopOrder', r.order); location.href = r.url; return; }
      box.textContent = errText(r || {});
    } catch (e) { let b = {}; try { b = JSON.parse(e.body); } catch { /* leer */ } box.textContent = errText(b); }
  });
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
