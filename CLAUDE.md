# bitcoin-uitleg (l3and3r.org)

Nederlandstalige, rustige uitleg over Bitcoin voor mensen zonder technische
achtergrond. Geen investeringsadvies, geen hype.

## Structuur
- `index.html` — homepage; `pages/*.html` — artikelpagina's
- `assets/style.css` — gedeelde stylesheet (donker thema, Bitcoin-oranje `#f7931a`);
  tokens bovenaan, daarna cascade layers: reset, basis, layout, onderdelen, hulp
- `assets/site.js` — gedeeld gedrag (mobiel menu, terug-naar-boven); geen inline scripts
- `assets/fonts/` — zelf gehoste lettertypen (Bricolage Grotesque voor koppen,
  Atkinson Hyperlegible Next voor tekst, beide OFL)
- `spaarpot/` — spaarpot-pagina voor de kinderen (eigen stijl, Baloo 2). Saldi staan
  versleuteld in `saldi.json`. `beheer.html` is de beheerpagina, `zakgeld.mjs` boekt elke
  1e van de maand het zakgeld via GitHub Actions, `kluis.mjs` is de gedeelde kern. Namen,
  bedragen, links en sleutels horen nooit leesbaar in deze openbare repo, in commitberichten
  of in het logboek van Actions
- `widgets/` — interactieve uitlegwidgets (losse HTML-bestanden, embed via iframe)

## Werkwijze
- Statische site, geen buildstap. Deploy via GitHub Pages vanaf `main`
  (custom domain via `CNAME`: l3and3r.org).
- Alle tekst in het Nederlands, je-vorm.
- Nieuwe widgets: gebruik de skill `.claude/skills/l3and3r-widget/` en draai
  `python .claude/skills/l3and3r-widget/scripts/check_widget.py <bestand>`.
- Geen tracking of analytics, geen externe dependencies tenzij nodig.
- Geen inline `style=""` in pagina's; gebruik de classes uit `assets/style.css`.
- Elke genummerde sectie begint met
  `<div class="section-number"><span class="block-no">01</span><span class="block-name">Naam</span></div>`;
  dat vormt de blokketen links in beeld.
