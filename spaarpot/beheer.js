/* Beheerpagina van de spaarpot. Beheercode = BEHEERSLEUTEL.GITHUBTOKEN.
   De code blijft alleen in het geheugen: na sluiten of een kwartier niets doen
   log je opnieuw in. Opslaan gaat rechtstreeks naar GitHub. */
import { openKasboek, sluit, saldo, voegToe, vandaagNL, vorigeMaand, zakgeld, haalKoers, naarSats } from './kluis.mjs';
import qrcode from './qrcode.mjs';

const API = 'https://api.github.com/repos/L3and3r/bitcoin-uitleg/contents/spaarpot/saldi.json';
const $ = id => document.getElementById(id);
const nf = new Intl.NumberFormat('nl-NL');
const ef = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
let sleutel = '', token = '', kas = null, koers = null, alles = false, bezig = false, klok;

const meld = (el, t, soort = '') => { el.textContent = t; el.className = soort; };
const el = (tag, tekst, klas) => { const e = document.createElement(tag); if (tekst !== undefined) e.textContent = tekst; if (klas) e.className = klas; return e; };
const datum = d => new Date(d + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
const euro = s => koers ? '≈ ' + ef.format(s / 1e8 * koers) : '';
const naam = id => kas.potten.find(p => p.id === id)?.naam || '?';
// "12,50" of "1.500" naar een getal
const getal = t => /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t = t.trim()) ? Number(t.replace(/\./g, '').replace(',', '.')) : /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : NaN;

async function github(opties = {}) {
  const r = await fetch(API + (opties.method ? '' : '?ref=main'), {
    ...opties, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' }
  });
  if (r.ok) return r.json();
  const e = new Error(r.status === 401 ? 'GitHub weigert je token. Misschien is hij verlopen.'
    : r.status === 403 || r.status === 404 ? 'Je token heeft geen schrijfrecht op bitcoin-uitleg.'
    : 'GitHub gaf fout ' + r.status + '.');
  e.status = r.status;
  throw e;
}
async function haal() {
  const j = await github();
  const bestand = JSON.parse(atob(j.content.replace(/\s/g, '')));
  try { return { sha: j.sha, bestand, kas: await openKasboek(bestand, sleutel) }; }
  catch { throw new Error('De beheersleutel past niet.'); }
}
/* Haalt altijd eerst de laatste stand op, past de wijziging daarop toe en schrijft
   alleen als er intussen niets veranderd is. */
async function bewaar(wijzig) {
  for (let i = 0; ; i++) {
    const nu = await haal();
    wijzig(nu.kas);
    const uit = await sluit(nu.bestand, nu.kas, sleutel, vandaagNL());
    try {
      await github({ method: 'PUT', body: JSON.stringify({ message: 'Spaarpot bijgewerkt', branch: 'main', sha: nu.sha, content: btoa(JSON.stringify(uit, null, 1) + '\n') }) });
      kas = nu.kas; teken(); return;
    } catch (e) { if (e.status !== 409 || i >= 2) throw e; }
  }
}
async function doe(meldEl, werk, klaar) {
  if (bezig) return false;
  bezig = true; document.querySelectorAll('button').forEach(b => b.disabled = true);
  meld(meldEl, 'Bezig…');
  try { await werk(); meld(meldEl, klaar, 'goed'); return true; }
  catch (e) { meld(meldEl, e.message || String(e), 'fout'); return false; }
  finally { bezig = false; document.querySelectorAll('button').forEach(b => b.disabled = false); }
}

function teken() {
  const gekozen = new Set([...document.querySelectorAll('#wie input:checked')].map(i => i.value));
  $('wie').replaceChildren(...kas.potten.map(p => {
    const l = el('label'), i = el('input'); i.type = 'checkbox'; i.value = p.id; i.checked = gekozen.has(p.id);
    l.append(i, el('span', p.naam)); return l;
  }));
  let totaal = 0;
  const rij = (n, s) => { const li = el('li'), b = el('div', nf.format(s) + ' sats', 'bedrag'); b.append(el('small', euro(s))); li.append(el('strong', n), b); return li; };
  const rijen = kas.potten.map(p => { const s = saldo(kas, p.id); totaal += s; return rij(p.naam, s); });
  $('saldi').replaceChildren(...rijen, rij('Totaal', totaal));

  $('zak').replaceChildren(...kas.potten.map(p => {
    const li = el('li'), l = el('label', p.naam), i = el('input'); l.style.margin = 0;
    i.type = 'text'; i.inputMode = 'decimal'; i.id = l.htmlFor = 'zak-' + p.id; i.value = String(p.zakgeld || 0).replace('.', ',');
    const w = el('div', '€ '); w.append(i); li.append(l, w); return li;
  }));
  const wie = $('deelWie').value;
  $('deelWie').replaceChildren(...kas.potten.map(p => new Option(p.naam, p.id)));
  if (wie) $('deelWie').value = wie;
  tekenLink();
  const v = vorigeMaand(vandaagNL()), klaar = kas.gedaan.includes(v.sleutel);
  $('zakInfo').textContent = klaar ? 'Gaat automatisch op de 1e van de maand. Zakgeld ' + v.naam + ' is verwerkt.'
    : 'Zakgeld ' + v.naam + ' is nog niet bijgeschreven. Dat gaat vanzelf, of doe het nu.';
  $('zakNu').hidden = klaar;

  const lijst = kas.mutaties.slice().sort((a, b) => b.d.localeCompare(a.d) || b.nr - a.nr);
  $('mut').replaceChildren(...(alles ? lijst : lijst.slice(0, 10)).map(m => {
    const li = el('li'), a = el('div', naam(m.id)), b = el('div', (m.s > 0 ? '+' : '−') + nf.format(Math.abs(m.s)), 'bedrag ' + (m.s > 0 ? 'in' : 'uit'));
    a.append(el('small', m.m + ' · ' + datum(m.d)));
    const w = el('button', 'Verwijder', 'klein'); w.type = 'button';
    w.setAttribute('aria-label', 'Verwijder ' + m.m + ' van ' + naam(m.id));
    w.onclick = () => {
      if (!w.dataset.zeker) { w.dataset.zeker = 1; w.textContent = 'Zeker weten?'; setTimeout(() => { delete w.dataset.zeker; w.textContent = 'Verwijder'; }, 4000); return; }
      doe($('meld'), () => bewaar(k => { k.mutaties = k.mutaties.filter(x => x.nr !== m.nr); }), 'Mutatie verwijderd.');
    };
    b.append(el('br'), w); li.append(a, b); return li;
  }));
  $('meer').hidden = alles || lijst.length <= 10;
  vooraf();
}

// Links delen: de sleutel van elke spaarpot staat versleuteld in het kasboek
const THEMAS = { '': 'Geen thema', zeil: '⛵ Zeilboot', kat: '🐱 Kat', wolf: '🐺 Wolf', piano: '🎹 Piano', rock: '🎧 Rock', turn: '🤸 Turnen' };
$('deelThema').append(...Object.entries(THEMAS).map(([k, t]) => new Option(t, k)));
const deelPot = () => kas.potten.find(p => p.id === $('deelWie').value);
function deelLink() {
  const p = deelPot();
  return new URL('./', location.href).href + '#' + (p.thema ? 'kind=' + p.thema + '&' : '') + 'pot=' + p.id + '.' + p.sleutel;
}
function tekenLink() {
  const p = deelPot();
  $('deelThema').value = p.thema || '';
  const q = qrcode(0, 'M'); q.addData(deelLink()); q.make();
  $('deelQr').innerHTML = q.createSvgTag({ scalable: true, margin: 2 });
  $('deelQr').setAttribute('aria-label', 'QR-code van ' + p.naam);
}
$('deelWie').addEventListener('change', () => { meld($('deelMeld'), ''); tekenLink(); });
$('deelThema').addEventListener('change', async () => {
  const id = $('deelWie').value, t = $('deelThema').value;
  await doe($('deelMeld'), () => bewaar(k => { k.potten.find(p => p.id === id).thema = t; }), 'Thema bewaard. Scan of deel de nieuwe link.');
  tekenLink();
});
$('deelKopie').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(deelLink()); meld($('deelMeld'), 'Link van ' + deelPot().naam + ' gekopieerd.', 'goed'); }
  catch { meld($('deelMeld'), 'Kopiëren lukt niet in deze browser.', 'fout'); }
});
$('deelKnop').hidden = !navigator.share;
$('deelKnop').addEventListener('click', () => navigator.share({ title: 'Spaarpot van ' + deelPot().naam, url: deelLink() }).catch(() => {}));

function invoer() {
  const ids = [...document.querySelectorAll('#wie input:checked')].map(i => i.value);
  const teken = Number(document.querySelector('[name=soort]:checked').value);
  const inEuro = document.querySelector('[name=een]:checked').value === 'eur';
  const n = getal($('bedrag').value);
  if (!ids.length) throw new Error('Kies voor wie het is.');
  if (!(n > 0)) throw new Error('Vul een bedrag in.');
  if (inEuro && !koers) throw new Error('De koers laadt niet. Vul het bedrag in sats in.');
  if (!inEuro && !Number.isInteger(n)) throw new Error('Sats zijn hele getallen.');
  const sats = inEuro ? naarSats(n, koers) : n;
  if (!(sats > 0)) throw new Error('Dit bedrag is te klein.');
  if (teken < 0) for (const id of ids) if (saldo(kas, id) < sats) throw new Error(naam(id) + ' heeft maar ' + nf.format(saldo(kas, id)) + ' sats.');
  return { ids, s: teken * sats, memo: $('memo').value.trim() || (teken > 0 ? 'Bijgeschreven' : 'Afgeschreven') };
}
function vooraf() {
  let t = '';
  try { const i = invoer(); t = (i.s > 0 ? 'Bij' : 'Af') + ': ' + nf.format(Math.abs(i.s)) + ' sats (' + euro(Math.abs(i.s)) + ') voor ' + i.ids.map(naam).join(', '); } catch {}
  $('vooraf').hidden = !t; $('vooraf').textContent = t;
}
$('boek').addEventListener('input', () => { meld($('meld'), ''); vooraf(); });
$('boek').addEventListener('submit', async e => {
  e.preventDefault();
  let i; try { i = invoer(); } catch (x) { return meld($('meld'), x.message, 'fout'); }
  if (await doe($('meld'), () => bewaar(k => { for (const id of i.ids) voegToe(k, id, i.s, i.memo, vandaagNL()); }),
    'Opgeslagen. Over een paar minuten staat het op de telefoons.')) {
    document.querySelectorAll('#wie input').forEach(x => x.checked = false); $('bedrag').value = ''; $('memo').value = ''; vooraf();
  }
});
$('zakForm').addEventListener('submit', e => {
  e.preventDefault();
  const nieuw = {};
  for (const p of kas.potten) { const n = getal($('zak-' + p.id).value); if (!(n >= 0 && n <= 1000)) return meld($('zakInfo'), 'Vul bij ' + p.naam + ' een bedrag in, of 0.', 'fout'); nieuw[p.id] = n; }
  doe($('zakInfo'), () => bewaar(k => { for (const p of k.potten) p.zakgeld = nieuw[p.id]; }), 'Bewaard. Dit geldt vanaf de volgende keer.');
});
$('zakNu').addEventListener('click', () => doe($('zakInfo'), async () => {
  const k = await haalKoers(); await bewaar(x => { zakgeld(x, vandaagNL(), k); });
}, 'Zakgeld bijgeschreven.'));
$('meer').addEventListener('click', () => { alles = true; teken(); });
$('csv').addEventListener('click', () => {
  const q = t => '"' + String(t).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"';
  const r = kas.mutaties.map(m => [m.d, q(naam(m.id)), m.s, q(m.m)].join(';'));
  const a = el('a'); a.href = URL.createObjectURL(new Blob(['\ufeffDatum;Naam;Sats;Omschrijving\r\n' + r.join('\r\n')], { type: 'text/csv' }));
  a.download = 'spaarpot-kasboek.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

// Inloggen en uitloggen
function weg() { sleutel = token = ''; kas = null; location.replace(location.pathname); }
const wakker = () => { clearTimeout(klok); if (kas) klok = setTimeout(weg, 15 * 60 * 1000); };
for (const t of ['click', 'input']) addEventListener(t, wakker);
$('uit').addEventListener('click', weg);
$('login').addEventListener('submit', async e => {
  e.preventDefault();
  const c = $('code').value.trim(), p = c.indexOf('.');
  if (p < 1) return meld($('loginMeld'), 'Dit is geen beheercode.', 'fout');
  sleutel = c.slice(0, p); token = c.slice(p + 1);
  await doe($('loginMeld'), async () => {
    kas = (await haal()).kas;
    try { koers = await haalKoers(); } catch { koers = null; }
    $('code').value = ''; $('login').hidden = $('instellen').hidden = true; $('app').hidden = $('uit').hidden = false;
    teken(); wakker();
  }, '');
});

// Eenmalig instellen, via de privé-link met #sleutel=...
const start = new URLSearchParams(location.hash.slice(1)).get('sleutel');
if (start) {
  history.replaceState(null, '', location.pathname);
  $('instellen').hidden = false;
  const kopie = async (t, ok) => { try { await navigator.clipboard.writeText(t); meld($('instelMeld'), ok, 'goed'); } catch { meld($('instelMeld'), 'Kopiëren lukt niet in deze browser.', 'fout'); } };
  $('kopSleutel').onclick = () => kopie(start, 'Beheersleutel gekopieerd.');
  $('kopCode').onclick = () => {
    const t = $('token').value.trim();
    if (!/^github_pat_\w{20,}$/.test(t)) return meld($('instelMeld'), 'Plak eerst je token. Die begint met github_pat_.', 'fout');
    $('code').value = start + '.' + t; kopie(start + '.' + t, 'Beheercode gekopieerd. Bewaar hem in Bitwarden en druk daarna op Openen.');
  };
}
