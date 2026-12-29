/* Schrijft het maandelijkse zakgeld bij. Draait via .github/workflows/zakgeld.yml.
   Meldt nooit namen of bedragen, want het logboek is openbaar.
   node zakgeld.mjs --test controleert alleen de sleutel en de koers. */
import { readFileSync, writeFileSync } from 'node:fs';
import { openKasboek, sluit, zakgeld, haalKoers, vandaagNL } from './kluis.mjs';

const pad = new URL('saldi.json', import.meta.url);
const sleutel = (process.env.SPAARPOT_SLEUTEL || '').trim();
const test = process.argv.includes('--test');
try {
  if (!sleutel) throw new Error('het geheim SPAARPOT_SLEUTEL ontbreekt in de instellingen van de repo');
  const bestand = JSON.parse(readFileSync(pad, 'utf8'));
  const kas = await openKasboek(bestand, sleutel).catch(() => { throw new Error('SPAARPOT_SLEUTEL past niet op het kasboek'); });
  const datum = process.env.SPAARPOT_DATUM || vandaagNL();
  const koers = await haalKoers();
  if (test) {
    console.log('Test geslaagd: de sleutel past en de koers is opgehaald. Er is niets geboekt.');
  } else if (zakgeld(kas, datum, koers)) {
    writeFileSync(pad, JSON.stringify(await sluit(bestand, kas, sleutel, datum), null, 1) + '\n');
    console.log('Zakgeld bijgeschreven.');
  } else {
    console.log('Het zakgeld van de afgelopen maand was al bijgeschreven.');
  }
} catch (e) {
  console.error('FOUT: ' + e.message);
  process.exit(1);
}
