/* Gedeelde kern van de spaarpot: versleutelen, rekenen en zakgeld.
   Wordt gebruikt door beheer.js (browser) en zakgeld.mjs (GitHub Actions).

   saldi.json:
     potten[id] = saldo en laatste mutaties, te openen met de link van dat kind
                  (ECDH P-256 + HKDF + AES-GCM; schrijven kan met de openbare sleutel)
     kasboek    = de volledige administratie, te openen met de beheersleutel (AES-GCM)
   Kasboek:
     { potten: [{ id, naam, zakgeld, sleutel, thema }], mutaties: [{ nr, id, d, s, m }], gedaan: ['2026-12'] }
     sleutel = geheime sleutel voor in de link, thema = kind uit kinderen.json,
     s = sats (+ bij, - af), zakgeld = euro per maand, gedaan = maanden waarvan
     het zakgeld al is bijgeschreven. */
const S = globalThis.crypto.subtle;
const EC = { name: 'ECDH', namedCurve: 'P-256' };
const tekst = new TextEncoder(), lees = new TextDecoder();

export const b64 = b => btoa(Array.from(new Uint8Array(b), c => String.fromCharCode(c)).join(''))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

// Opvullen met spaties, zodat de grootte van het bestand niets verraadt
function blok(obj, stap) {
  const b = tekst.encode(JSON.stringify(obj));
  const uit = new Uint8Array(Math.ceil(b.length / stap) * stap).fill(32);
  uit.set(b);
  return uit;
}

const beheerSleutel = s => {
  const ruw = unb64(s);
  if (ruw.length !== 32) throw new Error('Beheersleutel klopt niet');
  return S.importKey('raw', ruw, 'AES-GCM', false, ['encrypt', 'decrypt']);
};
const KB = tekst.encode('spaarpot-kasboek');

export async function openKasboek(bestand, sleutel) {
  const k = await beheerSleutel(sleutel);
  const { iv, ct } = bestand.kasboek;
  const p = await S.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: KB }, k, unb64(ct));
  return JSON.parse(lees.decode(p));
}

export const saldo = (kas, id) => kas.mutaties.reduce((t, m) => m.id === id ? t + m.s : t, 0);

async function sluitPot(id, pub, inhoud) {
  const eph = await S.generateKey(EC, true, ['deriveBits']);
  const ontv = await S.importKey('jwk', { kty: 'EC', crv: 'P-256', ...pub }, EC, false, []);
  const hk = await S.importKey('raw', await S.deriveBits({ name: 'ECDH', public: ontv }, eph.privateKey, 256), 'HKDF', false, ['deriveKey']);
  const aad = tekst.encode('spaarpot:' + id);
  const key = await S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: aad },
    hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await S.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, blok(inhoud, 2048));
  const e = await S.exportKey('jwk', eph.publicKey);
  return { pub, epk: { x: e.x, y: e.y }, iv: b64(iv), ct: b64(ct) };
}

/* Maakt het hele bestand opnieuw. Alles krijgt nieuwe versleuteling, dus van
   buiten is niet te zien wiens spaarpot is veranderd. */
export async function sluit(bestand, kas, sleutel, vandaag) {
  const potten = {};
  for (const p of kas.potten) {
    const s = saldo(kas, p.id);
    if (!Number.isSafeInteger(s) || s < 0) throw new Error('Saldo van ' + p.naam + ' zou onder nul komen');
    const tx = kas.mutaties.filter(m => m.id === p.id)
      .sort((a, b) => b.d.localeCompare(a.d) || b.nr - a.nr).slice(0, 10)
      .map(({ d, s, m }) => ({ d, s, m }));
    potten[p.id] = await sluitPot(p.id, bestand.potten[p.id].pub, { naam: p.naam, stand: vandaag, saldo: s, tx });
  }
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await S.encrypt({ name: 'AES-GCM', iv, additionalData: KB }, await beheerSleutel(sleutel), blok(kas, 8192));
  return { v: 2, potten, kasboek: { iv: b64(iv), ct: b64(ct) } };
}

export function voegToe(kas, id, sats, omschrijving, datum) {
  if (!kas.potten.some(p => p.id === id)) throw new Error('Onbekende spaarpot');
  if (!Number.isSafeInteger(sats) || sats === 0) throw new Error('Vul een bedrag in');
  const nr = kas.mutaties.reduce((h, m) => Math.max(h, m.nr), 0) + 1;
  kas.mutaties.push({ nr, id, d: datum, s: sats, m: omschrijving });
}

// Datum in Nederland, als 2026-12-31
export const vandaagNL = (nu = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(nu);

const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
// De afgelopen maand: op 2027-01-01 is dat { sleutel: '2026-12', naam: 'december' }
export function vorigeMaand(datum) {
  let [j, m] = datum.split('-').map(Number);
  if (--m === 0) { m = 12; j--; }
  return { sleutel: j + '-' + String(m).padStart(2, '0'), naam: MAANDEN[m - 1] };
}

export const naarSats = (eur, koers) => Math.round(eur / koers * 1e8);

// Schrijft het zakgeld van de afgelopen maand bij. Geeft false als dat al gedaan is.
export function zakgeld(kas, datum, koers) {
  const v = vorigeMaand(datum);
  if (kas.gedaan.includes(v.sleutel)) return false;
  for (const p of kas.potten)
    if (p.zakgeld > 0) voegToe(kas, p.id, naarSats(p.zakgeld, koers), 'zakgeld ' + v.naam, datum.slice(0, 8) + '01');
  kas.gedaan.push(v.sleutel);
  return true;
}

/* Koers in euro per bitcoin: de middelste van drie bronnen. Er moeten er minstens
   twee antwoorden die hooguit 3% verschillen, anders wordt er niets geboekt. */
const BRONNEN = [
  ['https://mempool.space/api/v1/prices', j => j.EUR],
  ['https://api.coinbase.com/v2/prices/BTC-EUR/spot', j => j.data.amount],
  ['https://api.kraken.com/0/public/Ticker?pair=XBTEUR', j => Object.values(j.result)[0].c[0]]
];
export async function haalKoers() {
  const r = await Promise.allSettled(BRONNEN.map(async ([url, pak]) => {
    const a = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const v = Number(pak(await a.json()));
    if (!(v > 1000)) throw new Error('ongeldig');
    return v;
  }));
  const k = r.filter(x => x.status === 'fulfilled').map(x => x.value).sort((a, b) => a - b);
  const mid = k.length === 3 ? k[1] : (k[0] + k[1]) / 2;
  if (k.length < 2 || k.filter(v => Math.abs(v / mid - 1) <= 0.03).length < 2) throw new Error('Geen betrouwbare koers gevonden');
  return mid;
}
