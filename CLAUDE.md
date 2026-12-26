# Concordia Venus scorecard

- **Layout:** the whole app is `index.html`, written in vanilla HTML, CSS and JS with no build step. It's served by GitHub Pages from the root of `main`.
- **Testing:** run `npm test` (`tests/scorecard.test.js`, Playwright with headless Chromium) after any change to `index.html`.
  - Extend that file when adding behaviour, instead of writing throwaway test scripts.
  - Use `npm run test:screenshots` to look at the layout (`tests/output/`, git-ignored).
  - In Claude Code cloud sessions Playwright and Chromium are preinstalled: don't `npm install playwright` there.
- **Scoring:** `referenceTotal` in the test file is an independent copy of the scoring formulas. If a rule changes, update both it and `index.html`.
- **Mobile first:** nothing may scroll sideways at 360px wide. The tests check this.
