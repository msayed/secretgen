import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { isSsidValid, qrModules, qrPath, wifiField, wifiPayload } from '../../../src/core/wifi';
import { getGenerator } from '../../../src/registry';

/**
 * Reads a WIFI: payload back, written from the ZXing rules rather than from wifiPayload: fields are K:value; a
 * backslash takes the next character literally; a value wrapped in unescaped double quotes loses them.
 */
function parseWifi(payload: string): Record<string, string> {
  expect(payload.startsWith('WIFI:')).toBe(true);
  expect(payload.endsWith(';;')).toBe(true);
  const fields: Record<string, string> = {};
  let i = 'WIFI:'.length;
  while (payload[i] !== ';') {
    const key = payload.slice(i, payload.indexOf(':', i));
    i += key.length + 1;
    let raw = '';
    let quoted = false;
    let value = '';
    for (; payload[i] !== ';'; i++) {
      if (payload[i] === '\\') {
        value += payload[++i];
        raw += 'x';
      } else {
        value += payload[i];
        raw += payload[i];
      }
    }
    if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
      quoted = true;
      value = value.slice(1, -1);
    }
    fields[key] = value;
    if (quoted) fields[`${key}:quoted`] = 'yes';
    i++;
  }
  return fields;
}

/** Draws the modules at 4 px each, with a white quiet zone, and decodes them with jsQR. */
function decode(modules: boolean[][]): string {
  const scale = 4;
  const margin = 4;
  const size = (modules.length + 2 * margin) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  modules.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (!dark) return;
      for (let y = 0; y < scale; y++) {
        for (let x = 0; x < scale; x++) {
          const at = (((r + margin) * scale + y) * size + (c + margin) * scale + x) * 4;
          pixels.fill(0, at, at + 3);
        }
      }
    }),
  );
  const result = jsQR(pixels, size, size);
  if (!result) throw new Error('QR code not found');
  return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(result.binaryData));
}

const HOSTILE_SSIDS = ['Guest', 'Café', 'a;b,c:d"e\\f', '\\;\\', '"quoted"', 'ABCD', '00ff', 'مقهى الضيوف', 'x 😀 y', ';;', 'P:x;S:y'];
const HOSTILE_PASSWORDS = ['correct horse', 'a;b,c:d"e\\f;;', 'DEADBEEF', '12345678', ' leading space', 'P:evil;S:x;;', '~!@#$%^&*()_+`'];

describe('wifiField', () => {
  it('escapes \\ ; , : and " with a backslash', () => {
    expect(wifiField('a\\b;c,d:e"f')).toBe('a\\\\b\\;c\\,d\\:e\\"f');
    expect(wifiField('plain name')).toBe('plain name');
  });
  it('quotes values a reader could take for hex', () => {
    expect(wifiField('ABCD')).toBe('"ABCD"');
    expect(wifiField('0123456789abcdef')).toBe('"0123456789abcdef"');
    expect(wifiField('ABCDG')).toBe('ABCDG');
  });
  it('matches the escaping example on the ZXing page', () => expect(`WIFI:S:${wifiField('"foo;bar\\baz"')};;`).toBe('WIFI:S:\\"foo\\;bar\\\\baz\\";;'));
});

describe('wifiPayload', () => {
  it('has the documented shape', () => {
    expect(wifiPayload({ ssid: 'mynetwork', password: 'mypass12', hidden: false })).toBe('WIFI:T:WPA;S:mynetwork;P:mypass12;;');
    expect(wifiPayload({ ssid: 'n', password: 'mypass12', hidden: true })).toBe('WIFI:T:WPA;S:n;P:mypass12;H:true;;');
  });

  it('parses back to the exact SSID and password for hostile input', () => {
    for (const ssid of HOSTILE_SSIDS) {
      for (const password of HOSTILE_PASSWORDS) {
        const f = parseWifi(wifiPayload({ ssid, password, hidden: false }));
        expect(f).toMatchObject({ T: 'WPA', S: ssid, P: password });
      }
    }
  });

  it('refuses SSIDs and passphrases WPA cannot use', () => {
    const ok = { ssid: 'n', password: 'mypass12', hidden: false };
    expect(isSsidValid('a'.repeat(32))).toBe(true);
    for (const ssid of ['', 'a'.repeat(33), 'é'.repeat(17), 'a\nb', 'a\u202Eb']) expect(() => wifiPayload({ ...ok, ssid }), JSON.stringify(ssid)).toThrow(RangeError);
    for (const password of ['short', 'a'.repeat(64), 'tab\there1', 'é'.repeat(8)]) expect(() => wifiPayload({ ...ok, password }), password).toThrow(RangeError);
  });
});

describe('QR code', () => {
  it('decodes back to exactly the payload, including UTF-8 names and every escaped character', () => {
    for (const ssid of HOSTILE_SSIDS) {
      const payload = wifiPayload({ ssid, password: HOSTILE_PASSWORDS[1] ?? '', hidden: ssid.length % 2 === 0 });
      expect(decode(qrModules(payload)), ssid).toBe(payload);
    }
  });

  it('decodes generated passwords of every charset and length', () => {
    const gen = getGenerator('wifi-password');
    for (const charset of ['safe', 'symbols', 'printable']) {
      for (const length of [8, 20, 63]) {
        const password = gen.generate({ ...gen.defaults, charset, length });
        const payload = wifiPayload({ ssid: 'Guest; "Lobby"', password, hidden: false });
        expect(parseWifi(payload).P).toBe(password);
        expect(decode(qrModules(payload))).toBe(payload);
      }
    }
  });

  it('draws one square per dark module inside the quiet zone', () => {
    const modules = qrModules('WIFI:T:WPA;S:n;P:mypass12;;');
    const dark = modules.flat().filter(Boolean).length;
    const d = qrPath(modules);
    expect(d.match(/M/g)).toHaveLength(dark);
    expect(d).toMatch(/^(M\d+ \d+h1v1h-1z)+$/);
    expect(d.startsWith('M4 4')).toBe(true); // finder pattern corner, after 4 modules of margin
  });
});
