// Wi-Fi network QR payload, "WIFI:T:WPA;S:<ssid>;P:<password>;;", and its QR module matrix.
// Format: https://github.com/zxing/zxing/wiki/Barcode-Contents#wi-fi-network-config-android-ios-11
//   "Special characters \, ;, ,, " and : should be escaped with a backslash (\) as in MECARD encoding."
//   S and P: "Enclose in double quotes if it is an ASCII name, but could be interpreted as hex (i.e. "ABCD")".

import qrcode from 'qrcode-generator';

export const WIFI_DOCS = 'https://github.com/zxing/zxing/wiki/Barcode-Contents#wi-fi-network-config-android-ios-11';

/** An SSID is at most 32 octets (IEEE 802.11); a WPA passphrase is 8 to 63 printable ASCII characters. */
export const SSID_MAX_BYTES = 32;
const PASSPHRASE = /^[\x20-\x7e]{8,63}$/;
// eslint-disable-next-line no-control-regex -- the point is to refuse control characters
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029\p{Cf}]/u;

const utf8 = new TextEncoder();

export function isSsidValid(ssid: string): boolean {
  const n = utf8.encode(ssid).length;
  return n >= 1 && n <= SSID_MAX_BYTES && !CONTROL.test(ssid);
}

/** One S: or P: field: backslash-escaped, and quoted when a reader could take it for hex. */
export function wifiField(value: string): string {
  const escaped = value.replace(/[\\;,:"]/g, (c) => `\\${c}`);
  return /^[0-9A-Fa-f]+$/.test(value) ? `"${escaped}"` : escaped;
}

export interface WifiNetwork {
  ssid: string;
  password: string;
  hidden: boolean;
}

/** Throws RangeError for an SSID or passphrase WPA cannot use. */
export function wifiPayload({ ssid, password, hidden }: WifiNetwork): string {
  if (!isSsidValid(ssid)) throw new RangeError('the network name must be 1 to 32 bytes, without control characters');
  if (!PASSPHRASE.test(password)) throw new RangeError('a WPA passphrase is 8 to 63 printable ASCII characters');
  return `WIFI:T:WPA;S:${wifiField(ssid)};P:${wifiField(password)};${hidden ? 'H:true;' : ''};`;
}

/**
 * QR modules for `text`, row by row (true = dark), in byte mode with UTF-8 bytes and error correction M.
 * qrcode-generator writes the low byte of each character, so the text goes in as one character per UTF-8 byte.
 */
export function qrModules(text: string): boolean[][] {
  const qr = qrcode(0, 'M');
  qr.addData(String.fromCharCode(...utf8.encode(text)), 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** SVG path data drawing each dark module as a 1×1 square, offset by a quiet zone of `margin` modules. */
export function qrPath(modules: boolean[][], margin = 4): string {
  let d = '';
  modules.forEach((row, r) => row.forEach((dark, c) => (d += dark ? `M${c + margin} ${r + margin}h1v1h-1z` : '')));
  return d;
}
