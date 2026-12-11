import { useId, useMemo, useState } from 'react';
import { WIFI_DOCS, qrModules, qrPath, wifiPayload } from '../core/wifi';
import { t } from '../i18n';
import { textButton } from './buttons';

const MARGIN = 4;

/**
 * A printable guest card: network name, password and a QR code phones can scan to join. The network name is
 * component state only, like the value itself: never in the URL hash or storage.
 */
export default function WifiCard({ password, masked }: { password: string; masked: boolean }) {
  const id = useId();
  const [ssid, setSsid] = useState('');
  const [hidden, setHidden] = useState(false);

  const qr = useMemo(() => {
    try {
      const modules = qrModules(wifiPayload({ ssid, password, hidden }));
      return { size: modules.length + 2 * MARGIN, path: qrPath(modules, MARGIN) };
    } catch (e) {
      if (e instanceof RangeError) return null;
      throw e;
    }
  }, [ssid, password, hidden]);

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3 border-t border-border pt-3 text-sm">
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {t('wifi.title')}
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={`${id}-ssid`} className="text-muted">
          {t('wifi.ssid')}
        </label>
        <input
          id={`${id}-ssid`}
          type="text"
          dir="auto"
          value={ssid}
          maxLength={32}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={`${id}-hint`}
          className="min-h-9 w-48 rounded-md border border-border bg-surface-raised px-2 py-1 text-base"
          onChange={(e) => setSsid(e.target.value)}
        />
      </div>
      <label className="flex min-h-9 items-center gap-2">
        <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} className="size-5 accent-accent-fg" />
        {t('wifi.hidden')}
      </label>
      <p id={`${id}-hint`} className="text-muted">
        {t('wifi.hint')}{' '}
        <a href={WIFI_DOCS} target="_blank" rel="noopener noreferrer" className="text-accent-fg underline">
          {t('docs.wifiQr')}
        </a>
      </p>

      {masked ? (
        <p className="text-muted">{t('wifi.masked')}</p>
      ) : ssid === '' ? null : qr === null ? (
        <p role="alert" className="rounded-md border border-danger p-3 text-danger">
          {t('wifi.invalid')}
        </p>
      ) : (
        <>
          {/* Black on white on screen and on paper, so any phone camera reads it. */}
          <div data-testid="wifi-card" className="print-card flex flex-col items-center gap-2 self-center rounded-lg border border-border bg-white p-4 text-center text-black">
            <p className="text-lg font-extrabold">{t('wifi.cardHeading')}</p>
            <svg
              role="img"
              aria-label={t('wifi.qrLabel', { ssid })}
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              shapeRendering="crispEdges"
              className="size-48"
            >
              <rect width={qr.size} height={qr.size} fill="#fff" />
              <path d={qr.path} fill="#000" />
            </svg>
            <p>{t('wifi.scan')}</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-start">
              <dt className="font-semibold">{t('wifi.network')}</dt>
              <dd dir="auto" className="break-all">
                {ssid}
              </dd>
              <dt className="font-semibold">{t('wifi.password')}</dt>
              <dd dir="ltr" className="break-all font-mono">
                {password}
              </dd>
            </dl>
          </div>
          <button type="button" className={`${textButton} self-start`} onClick={() => window.print()}>
            {t('wifi.print')}
          </button>
        </>
      )}
    </section>
  );
}
