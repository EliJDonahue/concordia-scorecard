// End-to-end checks for index.html, run in headless Chromium with Playwright.
// Usage: node tests/scorecard.test.js [--screenshots]
// Screenshots (with --screenshots) go to tests/output/, which git ignores.
const {chromium} = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'output');
const SHOTS = process.argv.includes('--screenshots');
let failures = 0;
const assert = (cond, msg) => {
  if (cond) console.log('ok   ', msg);
  else { failures++; console.log('FAIL ', msg); }
};

// The scoring rules from the original artifact, kept separate from index.html
// so the page is checked against an independent copy.
const MV = {mason: 3, farmer: 3, smith: 3, vintner: 4, weaver: 5};
function referenceTotal(d, mv, hasConcordia) {
  const n = v => Math.max(0, +v || 0);
  const goods = [['brick', 3], ['food', 4], ['tool', 5], ['wine', 6], ['cloth', 7]];
  const gv = goods.reduce((a, [g, v]) => a + n(d[g]) * v, 0);
  const minerva = Object.keys(MV).reduce((a, k) => a + n(d[k]) * n(d['h' + k]) * n(mv[k]), 0);
  return n(d.vc) * Math.floor((n(d.coins) + gv) / 10)
    + n(d.jc) * Math.min(n(d.jh), 15)
    + n(d.sc) * n(d.sp)
    + n(d.nc) * Math.min(2 * n(d.np), 14)
    + n(d.mc) * Math.min(2 * n(d.mt), 10)
    + n(d.rc) * Math.min(2 * n(d.rn), 12)
    + minerva + (hasConcordia ? 7 : 0);
}

function serve() {
  const types = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css'};
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end(); return;
    }
    res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream'});
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

(async () => {
  const server = await serve();
  const URL = `http://127.0.0.1:${server.address().port}/`;
  if (SHOTS) fs.mkdirSync(OUT, {recursive: true});
  const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({path: path.join(OUT, name), fullPage: true}); };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scorecard-'));

  const browser = await chromium.launch();
  const errors = [];
  const watch = pg => {
    pg.on('pageerror', e => errors.push(e.message));
    pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  };

  try {
    // ---------- phone ----------
    const ctx = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, acceptDownloads: true});
    const pg = await ctx.newPage();
    watch(pg);
    await pg.goto(URL);

    const noSideScroll = async label => {
      const r = await pg.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        w: innerWidth,
        wide: [...document.querySelectorAll('body *')]
          .filter(e => { const b = e.getBoundingClientRect(); return b.width && b.right > innerWidth + 0.5; })
          .map(e => e.tagName + '.' + e.className).slice(0, 5),
      }));
      assert(r.sw <= r.w && r.wide.length === 0, `no horizontal overflow (${label})${r.wide.length ? ' ' + r.wide.join(', ') : ''}`);
    };
    const order = () => pg.$$eval('.prow input[type=text]', e => e.map(x => x.value).join());

    await noSideScroll('setup');
    await shot(pg, 'phone-setup.png');

    // player count vs ruleset
    await pg.click('[data-count="3"]');
    assert(await pg.locator('.prow').count() === 3, 'count buttons set 3 players');
    await pg.click('[data-rs="team"]');
    assert(await pg.isDisabled('#start'), 'team play with 3 players blocks Start');
    assert((await pg.textContent('#cerr')).includes('4 or 6'), 'team play count message');
    assert(await pg.isVisible('#teamSetup'), 'team banner on setup');
    await pg.click('[data-rs="individual"]');
    await pg.click('[data-count="5"]');
    assert(!(await pg.isDisabled('#start')), 'individual play with 5 players allows Start');

    // names, colors, map, date
    const names = ['Mary', 'Erin', 'Heather', 'Eli', 'Evan'];
    for (let i = 0; i < 5; i++) await pg.locator('.prow input[type=text]').nth(i).fill(names[i]);
    assert(await pg.locator('.prow').nth(1).locator('[data-color="red"]').isDisabled(), 'a taken color is disabled for others');
    await pg.locator('.prow').nth(1).locator('[data-color="white"]').click();
    await pg.selectOption('#map', 'Hellas');
    await pg.fill('#date', '2026-12-20');

    // reordering: arrows, touch drag, mouse drag
    await pg.locator('.prow').nth(4).locator('[data-up]').click();
    assert(await order() === 'Mary,Erin,Heather,Evan,Eli', 'arrow button reorders');

    const cdp = await ctx.newCDPSession(pg);
    const h = await pg.locator('.prow').nth(4).locator('.handle').boundingBox();
    const top = await pg.locator('.prow').nth(0).boundingBox();
    const x = h.x + h.width / 2, y = h.y + h.height / 2;
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
    for (let yy = y; yy > top.y + 5; yy -= 15) await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y: yy}]});
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    await pg.waitForTimeout(100);
    assert(await order() === 'Eli,Mary,Erin,Heather,Evan', 'touch drag reorders');

    const h2 = await pg.locator('.prow').nth(0).locator('.handle').boundingBox();
    const last = await pg.locator('.prow').nth(4).boundingBox();
    await pg.mouse.move(h2.x + h2.width / 2, h2.y + h2.height / 2);
    await pg.mouse.down();
    await pg.mouse.move(h2.x + h2.width / 2, last.y + last.height - 5, {steps: 20});
    await pg.mouse.up();
    assert(await order() === 'Mary,Erin,Heather,Evan,Eli', 'mouse drag reorders');

    // scoring against the reference formulas
    await pg.click('#start');
    await noSideScroll('scoring, empty');
    assert((await pg.textContent('#sub')).includes('Hellas'), 'subtitle shows the map');
    let seed = 1;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) % 7;
    const keys = ['vc', 'coins', 'brick', 'food', 'tool', 'wine', 'cloth', 'jc', 'jh', 'sc', 'sp', 'nc', 'np', 'mc', 'mt', 'rc', 'rn', 'farmer', 'hfarmer', 'weaver', 'hweaver'];
    const data = [];
    for (let i = 0; i < 5; i++) {
      await pg.locator('.tab').nth(i).click();
      const d = {};
      for (const k of keys) {
        d[k] = rnd() + (k === 'coins' ? 10 : 0) + (k === 'jh' ? 12 : 0);
        await pg.fill('#f-' + k, String(d[k]));
      }
      data.push(d);
    }
    await pg.selectOption('#conc', {label: 'Erin'});
    const shown = await pg.$$eval('.tab small', e => e.map(x => +x.textContent));
    const expected = data.map((d, i) => referenceTotal(d, MV, i === 1));
    assert(JSON.stringify(shown) === JSON.stringify(expected), `totals match the reference (${shown} vs ${expected})`);
    await noSideScroll('scoring, filled');
    assert(await pg.isVisible('#bcards') && !(await pg.isVisible('.tblwrap')), 'phone shows breakdown cards, not the table');
    await shot(pg, 'phone-scoring.png');

    // ties and the Praefectus Magnus (seating: Mary, Erin, Heather, Evan, Eli)
    for (let i = 0; i < 5; i++) {
      await pg.locator('.tab').nth(i).click();
      await pg.click('#resetP'); await pg.click('#resetP');
    }
    await pg.selectOption('#conc', '');
    for (const i of [0, 2]) {
      await pg.locator('.tab').nth(i).click();
      await pg.fill('#f-sc', '2'); await pg.fill('#f-sp', '5');
    }
    let tie = await pg.textContent('#tie');
    assert(tie.includes('Tie at 10') && tie.includes('Set the Praefectus'), 'unresolved tie asks for the PM holder');
    await pg.selectOption('#pm', {label: 'Erin'});
    assert((await pg.textContent('#tie')).includes('Mary wins'), 'PM with Erin: Mary (to her right) wins');
    await pg.selectOption('#pm', {label: 'Evan'});
    assert((await pg.textContent('#tie')).includes('Heather wins'), 'PM with Evan: Heather (to his right) wins');
    await pg.selectOption('#pm', {label: 'Mary'});
    assert((await pg.textContent('#tie')).includes('Mary wins (holds it)'), 'tied PM holder wins');
    assert((await pg.textContent('.row.win .nm')).includes('Mary'), 'winner row is highlighted');
    // standings use Roman numerals
    const places = await pg.$$eval('.row .pos', e => e.map(x => x.textContent));
    assert(places[0] === 'I' && places.every(p => /^[IVX]+$/.test(p)), `standings show Roman numerals (${places})`);
    assert(await pg.getAttribute('.row .pos >> nth=0', 'aria-label') === 'Place 1', 'Roman place has a readable label');


    // download
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#dl')]);
    assert(dl.suggestedFilename() === 'concordia-venus-2026-12-20.html', 'download is named with the date played');
    const reportPath = path.join(tmp, 'report.html');
    await dl.saveAs(reportPath);
    const html = fs.readFileSync(reportPath, 'utf8');
    assert(html.indexOf('Final standings') < html.indexOf('Scores by player'), 'report puts standings before player detail');
    assert(html.includes('Hellas') && html.includes('December 20, 2026'), 'report header has map and date');

    // team play from the scoring view
    await pg.click('#editSetup');
    await pg.click('[data-rs="team"]');
    assert(await pg.isDisabled('#start'), 'team play with 5 players blocks Start');
    await pg.click('[data-rs="individual"]');
    await pg.click('#start');

    // leave-page warning and restore
    let dialogType = null;
    pg.once('dialog', async d => { dialogType = d.type(); await d.accept(); });
    await pg.reload();
    assert(dialogType === 'beforeunload', 'reload asks before leaving');
    assert(await pg.isVisible('#score'), 'reload restores the scoring view');
    assert((await pg.textContent('#tie')).includes('Mary wins'), 'reload restores the scores');

    // removing a player with scores
    await pg.click('#editSetup');
    let msg = null;
    pg.once('dialog', async d => { msg = d.message(); await d.dismiss(); });
    await pg.locator('.prow').nth(2).locator('[data-rm]').click();
    assert(msg && msg.includes('Heather'), 'removing a scored player asks first');
    assert(await pg.locator('.prow').count() === 5, 'declining keeps the player');

    // new game
    await pg.click('#start');
    await pg.click('#newGame'); await pg.click('#newGame');
    assert(await pg.isVisible('#setup'), 'New game returns to setup');
    assert(await pg.inputValue('.prow input[type=text] >> nth=0') === '', 'New game wipes names');

    // the downloaded report on a phone
    const rp = await browser.newPage({viewport: {width: 390, height: 844}});
    await rp.goto('file://' + reportPath);
    const rw = await rp.evaluate(() => document.documentElement.scrollWidth);
    assert(rw <= 390, 'downloaded report has no horizontal scroll');
    await shot(rp, 'report.png');

    // narrowest common phone
    const small = await browser.newPage({viewport: {width: 360, height: 800}});
    watch(small);
    await small.goto(URL);
    const over = () => small.evaluate(() => [...document.querySelectorAll('body *')].filter(e => { const b = e.getBoundingClientRect(); return b.width && b.right > innerWidth + 0.5; }).length);
    assert(await over() === 0, 'no overflow at 360px (setup)');
    await small.click('#start');
    assert(await over() === 0, 'no overflow at 360px (scoring)');

    // desktop
    const desk = await browser.newPage({viewport: {width: 1280, height: 900}});
    watch(desk);
    await desk.goto(URL);
    await desk.click('#start');
    await desk.fill('#f-vc', '1'); await desk.fill('#f-coins', '25');
    const deskLabels = await desk.$$eval('.actions .bl', e => e.map(x => x.getBoundingClientRect().width > 1));
    assert(deskLabels.length === 3 && deskLabels.every(Boolean), 'desktop shows text labels beside the icons');
    assert(await desk.isVisible('.tblwrap') && !(await desk.isVisible('#bcards')), 'desktop shows the breakdown table');
    await shot(desk, 'desktop-scoring.png');

    // icon buttons: one row on the narrowest phone, full names for screen readers
    await small.reload();
    const rowTops = await small.$$eval('.actions > button', e => e.map(x => Math.round(x.getBoundingClientRect().top)));
    assert(rowTops.length === 4 && new Set(rowTops).size === 1, 'action buttons fit on one row at 360px');
    for (const name of ['Edit setup', 'Download scorecard', 'Print / Save as PDF', 'Dark mode'])
      assert(await small.getByRole('button', {name, exact: true}).isVisible(), `button named "${name}" at 360px`);

    // light/dark toggle
    const themePage = async scheme => {
      const c = await browser.newContext({viewport: {width: 390, height: 844}, colorScheme: scheme});
      const p = await c.newPage(); watch(p); await p.goto(URL); return p;
    };
    const theme = p => p.evaluate(() => document.documentElement.dataset.theme);
    const label = (p, s) => p.locator(s + ' [data-theme-toggle]').textContent();
    const tp = await themePage('light');
    assert(await theme(tp) === 'light' && (await label(tp, '#setup')) === 'Dark mode', 'follows a light system; offers Dark mode');
    await tp.click('#setup [data-theme-toggle]');
    assert(await theme(tp) === 'dark' && (await label(tp, '#setup')) === 'Light mode', 'one tap switches to dark');
    assert(await tp.evaluate(() => getComputedStyle(document.documentElement).colorScheme) === 'dark', 'form controls follow the theme');
    await tp.click('#start');
    assert((await label(tp, '#score')) === 'Light mode', 'scoring toggle agrees with setup');
    await tp.reload();
    assert(await theme(tp) === 'dark', 'theme choice survives a reload');
    await tp.click('#score [data-theme-toggle]');
    assert(await theme(tp) === 'light', 'second tap switches back to light');
    const tp2 = await themePage('dark');
    assert(await theme(tp2) === 'dark' && (await label(tp2, '#setup')) === 'Light mode', 'follows a dark system; offers Light mode');

    // text contrast (WCAG AA) on setup and scoring, light and dark
    const contrast = p => p.evaluate(() => {
      const parse = c => { const k = c.startsWith('color(srgb') ? 255 : 1; const m = c.replace(/^color\(srgb/, '').match(/[\d.]+/g).map(Number); return {r: m[0] * k, g: m[1] * k, b: m[2] * k, a: m[3] ?? 1}; };
      const mix = (t, b) => ({r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1});
      const lum = ({r, g, b}) => [r, g, b].map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
      const bgOf = el => { const st = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a) { st.push(c); if (c.a >= 1) break; } } return st.reverse().reduce((o, c) => mix(c, o), {r: 255, g: 255, b: 255, a: 1}); };
      const bad = [];
      for (const el of document.querySelectorAll('body *')) {
        if (!el.offsetParent || el.closest(':disabled')) continue;
        const text = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || (el.matches('input,select') && (el.value || el.placeholder));
        if (!text) continue;
        const cs = getComputedStyle(el), bg = bgOf(el), fg = mix(parse(cs.color), bg);
        const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x), ratio = (hi + .05) / (lo + .05);
        const size = parseFloat(cs.fontSize), large = size >= 24 || (+cs.fontWeight >= 700 && size >= 18.66);
        if (ratio < (large ? 3 : 4.5)) bad.push(`${el.tagName}.${el.className} "${el.textContent.trim().slice(0, 20)}" ${ratio.toFixed(2)}`);
      }
      return bad;
    });
    for (const [p, mode] of [[tp, 'light'], [tp2, 'dark']]) {
      await p.reload();
      if (!(await p.isVisible('#setup'))) await p.click('#editSetup');
      const setupBad = await contrast(p);
      await p.click('#start');
      const scoreBad = await contrast(p);
      const bad = [...setupBad, ...scoreBad];
      assert(bad.length === 0, `text contrast meets WCAG AA in ${mode} mode${bad.length ? ': ' + bad.slice(0, 5).join('; ') : ''}`);
    }

    assert(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  } catch (e) {
    failures++;
    console.log('FAIL  test run threw:', e.message);
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(tmp, {recursive: true, force: true});
  }
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
