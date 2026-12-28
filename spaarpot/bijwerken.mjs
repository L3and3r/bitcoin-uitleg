#!/usr/bin/env node
/* Werkt saldi.json bij: de versleutelde saldi achter de spaarpot-pagina.

   Eerste keer:  node bijwerken.mjs --nieuw potten.json links.json
   Daarna:       node bijwerken.mjs potten.json

   potten.json  = privé, NOOIT in deze repo:
                  [{"id":"...", "naam":"...", "stand":"2026-12-28", "saldo":123,
                    "tx":[{"d":"2026-12-28","s":123,"m":"Zakgeld"}]}]
                  (bij --nieuw mag "id" ontbreken; die wordt dan gemaakt)
   links.json   = privé: per spaarpot de geheime sleutel voor in de link.

   Bijwerken kan met alleen de openbare sleutels uit saldi.json. Lezen kan
   alleen met de sleutel uit de link van het kind (ECDH P-256, HKDF, AES-GCM). */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { webcrypto as wc } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const HIER = dirname(fileURLToPath(import.meta.url));
const DOEL = join(HIER, 'saldi.json');
const b64 = b => Buffer.from(b).toString('base64url');
const EC = { name: 'ECDH', namedCurve: 'P-256' };
const GROOTTE = 2048;   // vaste lengte, zodat de grootte niets verraadt
const MAX_TX = 10;

const stop = m => { console.error('FOUT: ' + m); process.exit(1); };
const args = process.argv.slice(2);
const nieuw = args[0] === '--nieuw' && !!args.shift();
const [invoer, linksUit] = args;
if (!invoer || (nieuw && !linksUit)) stop('gebruik: node bijwerken.mjs [--nieuw] potten.json [links.json]');
for (const p of [invoer, linksUit].filter(Boolean))
  if (resolve(p).startsWith(resolve(HIER, '..') + '/')) stop(p + ' is privé en hoort niet in de repo');
if (nieuw && existsSync(DOEL)) stop('saldi.json bestaat al; met --nieuw zouden alle links ongeldig worden');

const potten = JSON.parse(readFileSync(invoer, 'utf8'));
const oud = nieuw ? { potten: {} } : JSON.parse(readFileSync(DOEL, 'utf8'));
const geheim = {};
const uit = {};

for (const p of potten) {
  if (!p.naam || !Number.isInteger(p.saldo) || p.saldo < 0) stop('ongeldige naam of saldo bij ' + (p.id || p.naam));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.stand || '')) stop('ongeldige datum "stand" bij ' + (p.id || p.naam));
  let pub;
  if (nieuw) {
    p.id = b64(wc.getRandomValues(new Uint8Array(6)));
    const k = await wc.subtle.exportKey('jwk', (await wc.subtle.generateKey(EC, true, ['deriveBits'])).privateKey);
    pub = { x: k.x, y: k.y };
    geheim[p.id] = { naam: p.naam, pot: p.id + '.' + k.d };
  } else {
    pub = oud.potten[p.id]?.pub || stop('onbekende spaarpot ' + p.id);
  }
  const tx = (p.tx || []).slice().sort((a, b) => b.d.localeCompare(a.d)).slice(0, MAX_TX);
  const tekst = Buffer.from(JSON.stringify({ naam: p.naam, stand: p.stand, saldo: p.saldo, tx }));
  if (tekst.length > GROOTTE) stop('te veel tekst bij ' + p.id);
  const blok = Buffer.concat([tekst, Buffer.alloc(GROOTTE - tekst.length, 0x20)]);

  const eph = await wc.subtle.generateKey(EC, true, ['deriveBits']);
  const ontv = await wc.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', ...pub }, EC, false, []);
  const bits = await wc.subtle.deriveBits({ name: 'ECDH', public: ontv }, eph.privateKey, 256);
  const hk = await wc.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  const aad = new TextEncoder().encode('spaarpot:' + p.id);
  const key = await wc.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: aad },
    hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = wc.getRandomValues(new Uint8Array(12));
  const ct = await wc.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, blok);
  const e = await wc.subtle.exportKey('jwk', eph.publicKey);
  uit[p.id] = { pub, epk: { x: e.x, y: e.y }, iv: b64(iv), ct: b64(ct) };
}
const mist = Object.keys(oud.potten).filter(id => !uit[id]);
if (mist.length) stop('deze spaarpotten ontbreken in de invoer: ' + mist.join(', '));

writeFileSync(DOEL, JSON.stringify({ v: 1, potten: uit }, null, 1) + '\n');
if (nieuw) {
  writeFileSync(linksUit, JSON.stringify(geheim, null, 1), { mode: 0o600 });
  writeFileSync(invoer, JSON.stringify(potten, null, 1), { mode: 0o600 });
}
console.log(Object.keys(uit).length + ' spaarpotten versleuteld');
