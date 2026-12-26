# Concordia Venus scorecard

A mobile-friendly final-scoring calculator for **Concordia Venus**, for individual play.

**Live page:** https://elijdonahue.github.io/concordia-scorecard/

## Using it

1. **Set up the game.**
   - Pick the ruleset (Individual or Team), the map and the date you played.
   - Choose 2–5 players and give each a name and a color.
   - List players in seating order, clockwise. Drag the ⠿ handle or use the ▲▼ buttons to reorder. The seating order is used to break ties with the Praefectus Magnus.
2. **Score.**
   - Pick a player and fill in their god cards, houses, provinces, colonists, goods and money. The standings update as you type.
   - Set who took the Concordia card (+7 VP) and who holds the Praefectus Magnus.
   - Check the Minerva specialist values against your cards. They're prefilled with Mason 3, Farmer 3, Smith 3, Vintner 4 and Weaver 5, and only the Farmer value is confirmed by the rulebook example.
3. **Save the result.**
   - **Download scorecard** saves a dated, self-contained file such as `concordia-venus-2026-12-26.html`. It has the final standings at the top, followed by every player's points per god and the numbers behind them.
   - **Print / Save as PDF** prints the same layout.
   - On a phone these two buttons show as icons (a download arrow and a printer) so the button row fits on one line.
4. **Light or dark.** The page follows your device's setting. The moon/sun button, next to **Start scoring** and in the scoring buttons, switches it, and your browser remembers the choice.

## Notes

- **Team play** isn't implemented yet. If you choose it, the page says so and hides scoring.
- **Saving:** the game in progress is saved in your browser on this device only, and it comes back if you reload. **New game** wipes it. The browser asks before you leave the page once anything has been entered.
- **Player counts** follow the official ranges: 2–5 for individual play, 4 or 6 for team play.
- **No build step:** the whole app is `index.html`. Open it locally or serve it with GitHub Pages from the root of `main`.

## Development

- **No dependencies to run the app.** Edit `index.html` and open it in a browser.
- **Tests:** `tests/scorecard.test.js` drives the page in headless Chromium with [Playwright](https://playwright.dev). It checks:
  - layout at 360px, 390px and 1280px wide, with no sideways scrolling
  - scoring, checked against an independent copy of the formulas
  - Praefectus Magnus tiebreaks
  - the download
  - the leave-page warning, autosave and restore
  - drag, touch and arrow reordering
  - the ruleset and player-count rules
  - the light/dark toggle, the icon buttons and Roman-numeral places
  - text contrast against WCAG AA in light and dark mode
- **Running the tests:**
  ```sh
  npm i --no-save playwright && npx playwright install chromium   # first time only
  npm test                    # prints ok/FAIL per check, exits 1 on any failure
  npm run test:screenshots    # also saves screenshots to tests/output/ (git-ignored)
  ```

---

*Unofficial fan-made scoring aid; not affiliated with PD-Verlag / Rio Grande Games.*
