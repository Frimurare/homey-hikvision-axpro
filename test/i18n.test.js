'use strict';
// Every user-facing control error, in all 15 locales, must render with its
// placeholders filled. Field report 2026-10-30 (1.8.1): Dutch users saw the raw
// "{{area}} is {{current}} ..." because Homey uses __name__, not {{name}}.
// Run: node --test test/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { userError, fill } = require('../lib/userError');

const DIR = path.join(__dirname, '..', 'locales');
const LANGS = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', ''));
const load = (lang) => JSON.parse(fs.readFileSync(path.join(DIR, `${lang}.json`), 'utf8'));
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), obj);

// Two runtimes: one that returns the raw string (no substitution at all) and
// one that substitutes Homey-style __name__. Both must give a complete text.
const rawT = (strings) => (key) => lookup(strings, key) || key;
const homeyT = (strings) => (key, tokens) => {
  const s = lookup(strings, key);
  return s ? fill(s, tokens || {}) : key;
};

const ERRORS = [
  { code: 'AREA_STATE', area: 'Gehele huis', current: 'stay', want: 'away' },
  { code: 'AREA_STATE', area: '*', current: 'stay/disarm', want: 'away' },
  { code: 'ARM_BLOCKED', area: 'Gehele huis', current: 'stay', want: 'away',
    zones: [{ id: 3, name: 'Hal PIR', why: 'active' }, { id: 1, name: 'Voordeur', why: 'open' }] },
  { code: 'ARM_REFUSED', area: 'Gehele huis', current: 'stay', want: 'away', zones: [] },
  { code: 'ARM_REFUSED', area: 'Gehele huis', current: 'disarm', want: 'away', zones: [] },
  { code: 'SWITCH_FAILED_RESTORED', area: 'Gehele huis', current: 'stay', want: 'away',
    zones: [{ id: 3, name: 'Hal PIR', why: 'active' }] },
  { code: 'SWITCH_FAILED_DISARMED', area: 'Gehele huis', current: 'disarm', want: 'away', zones: [] },
  { code: 'SIREN_NOT_SUPPORTED' },
];

test('15 locales present', () => {
  assert.strictEqual(LANGS.length, 15, LANGS.join(','));
});

test('no {{…}} placeholders anywhere in errors.* (Homey only fills __name__)', () => {
  for (const lang of LANGS) {
    for (const [k, v] of Object.entries(load(lang).errors)) {
      assert.ok(!/\{\{|\}\}/.test(v), `${lang} errors.${k}: ${v}`);
    }
  }
});

test('every locale has the same errors.* and settings.* keys as English', () => {
  const en = load('en');
  for (const lang of LANGS) {
    const l = load(lang);
    for (const sec of ['errors', 'settings']) {
      assert.deepStrictEqual(Object.keys(l[sec]).sort(), Object.keys(en[sec]).sort(), `${lang} ${sec}`);
    }
  }
});

test('placeholders used in each translation are the ones English uses', () => {
  const en = load('en');
  const ph = (s) => [...new Set(String(s).match(/__[a-z]+__/g) || [])].sort();
  for (const lang of LANGS) {
    for (const [k, v] of Object.entries(load(lang).errors)) {
      assert.deepStrictEqual(ph(v), ph(en.errors[k]), `${lang} errors.${k}`);
    }
  }
});

for (const runtime of [['raw', rawT], ['homey', homeyT]]) {
  test(`all errors render fully in all 15 languages (${runtime[0]} runtime)`, () => {
    for (const lang of LANGS) {
      const T = runtime[1](load(lang));
      for (const e of ERRORS) {
        const src = Object.assign(new Error('x'), e);
        const out = userError(src, T);
        assert.notStrictEqual(out, src, `${lang} ${e.code}: no translation used`);
        const m = out.message;
        assert.ok(!/\{\{|\}\}/.test(m), `${lang} ${e.code}: ${m}`);
        assert.ok(!/__[a-zA-Z0-9_]+__/.test(m), `${lang} ${e.code}: ${m}`);
        assert.ok(!/\berrors\./.test(m), `${lang} ${e.code}: untranslated key in ${m}`);
        if (e.area && e.area !== '*') assert.ok(m.includes(e.area), `${lang} ${e.code}: area missing in ${m}`);
        for (const z of (e.zones || [])) assert.ok(m.includes(z.name), `${lang} ${e.code}: zone missing in ${m}`);
        assert.strictEqual(out.code, e.code);
      }
    }
  });
}

test('the exact Dutch message from the field report now reads naturally', () => {
  const out = userError(Object.assign(new Error('x'), { code: 'AREA_STATE', area: 'Gehele huis', current: 'stay', want: 'away' }),
    rawT(load('nl')));
  assert.strictEqual(out.message, 'Gehele huis is ingeschakeld (thuis), daarom accepteerde het paneel "ingeschakeld (afwezig)" niet. '
    + 'Wijzig het via het paneel of schakel eerst uit en probeer het opnieuw.');
});

test('English ARM_BLOCKED names the zones and why', () => {
  const out = userError(Object.assign(new Error('x'), ERRORS[2]), rawT(load('en')));
  assert.match(out.message, /^Gehele huis could not be set to armed \(away\)\. Blocked by: 'Hal PIR' \(active\), 'Voordeur' \(open\)\./);
});

test('unknown errors pass through untouched', () => {
  const e = new Error('PUT x -> 500');
  assert.strictEqual(userError(e, rawT(load('en'))), e);
});
