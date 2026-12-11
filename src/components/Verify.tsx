import { useEffect, useState } from 'react';
import { formatInt, t } from '../i18n';

interface Resource {
  url: string;
  origin: string;
}

const CSP_SELECTOR = 'meta[http-equiv="content-security-policy" i]';

/** Everything the page has loaded so far: the document itself plus every sub-resource, grouped by origin. */
function useLoadedResources(): Resource[] {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const seen = new Set<string>();
    const collect = (entries: PerformanceEntryList): void => {
      let changed = false;
      for (const e of entries) {
        if (!seen.has(e.name)) {
          seen.add(e.name);
          changed = true;
        }
      }
      if (changed) setUrls([...seen]);
    };
    collect(performance.getEntriesByType('navigation'));
    collect(performance.getEntriesByType('resource'));
    const observer = new PerformanceObserver((list) => collect(list.getEntries()));
    observer.observe({ type: 'resource', buffered: true });
    return () => observer.disconnect();
  }, []);
  return urls.flatMap((url) => {
    try {
      return [{ url, origin: new URL(url).origin }];
    } catch {
      return [];
    }
  });
}

interface Worker {
  supported: boolean;
  controlling: boolean;
  state: string | null;
  precached: number;
  online: boolean;
}

function useWorker(): Worker {
  const [w, setW] = useState<Worker>({ supported: true, controlling: false, state: null, precached: 0, online: true });
  useEffect(() => {
    let alive = true;
    const read = async (): Promise<void> => {
      if (!('serviceWorker' in navigator)) {
        if (alive) setW((p) => ({ ...p, supported: false, online: navigator.onLine }));
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration();
      let precached = 0;
      for (const name of await caches.keys()) {
        if (name.includes('precache')) precached += (await (await caches.open(name)).keys()).length;
      }
      if (!alive) return;
      setW({
        supported: true,
        controlling: navigator.serviceWorker.controller !== null,
        state: registration?.active?.state ?? null,
        precached,
        online: navigator.onLine,
      });
    };
    void read();
    const again = (): void => void read();
    window.addEventListener('online', again);
    window.addEventListener('offline', again);
    navigator.serviceWorker?.addEventListener('controllerchange', again);
    const timer = window.setInterval(again, 2000);
    return () => {
      alive = false;
      window.removeEventListener('online', again);
      window.removeEventListener('offline', again);
      navigator.serviceWorker?.removeEventListener('controllerchange', again);
      window.clearInterval(timer);
    };
  }, []);
  return w;
}

/** Keeps a URL in left-to-right order inside an Arabic sentence (LRI ... PDI). */
const isolate = (text: string): string => `\u2066${text}\u2069`;

const card = 'rounded-lg border border-border bg-surface p-pad';

export default function Verify() {
  const resources = useLoadedResources();
  const worker = useWorker();
  const [csp, setCsp] = useState<string | null | undefined>(undefined);
  useEffect(() => setCsp(document.querySelector(CSP_SELECTOR)?.getAttribute('content') ?? null), []);

  const origins = new Map<string, string[]>();
  for (const r of resources) origins.set(r.origin, [...(origins.get(r.origin) ?? []), r.url]);
  const directives = (csp ?? '')
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean);
  const unsafe = /'unsafe-(inline|eval)'/.test(csp ?? '');

  return (
    <div className="flex flex-col gap-5">
      <section className={card} aria-labelledby="v-origins">
        <h2 id="v-origins" className="mb-2 text-xl font-bold">{t('verify.origins.title')}</h2>
        <p data-testid="origin-summary" className="mb-3">
          {origins.size === 1
            ? t('verify.origins.one', { count: formatInt(resources.length), origin: isolate([...origins.keys()].join('')) })
            : t('verify.origins.many', { n: formatInt(origins.size), site: isolate(window.location.origin) })}
        </p>
        <ul className="flex flex-col gap-2">
          {[...origins].map(([origin, urls]) => (
            <li key={origin} data-testid="origin">
              <details>
                <summary className="cursor-pointer">
                  <bdi dir="ltr" className="font-mono">{origin}</bdi> · {t('verify.origins.count', { count: formatInt(urls.length) })}
                </summary>
                <ul dir="ltr" className="mt-2 flex flex-col gap-1 ps-4 font-mono text-sm text-muted">
                  {urls.map((u) => (
                    <li key={u} className="break-all">{u.slice(origin.length)}</li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      </section>

      <section className={card} aria-labelledby="v-csp">
        <h2 id="v-csp" className="mb-2 text-xl font-bold">{t('verify.csp.title')}</h2>
        {csp === null && <p data-testid="csp-status">{t('verify.csp.none')}</p>}
        {csp && (
          <>
            <p data-testid="csp-status" className="mb-3">{unsafe ? t('verify.csp.unsafe') : t('verify.csp.clean')}</p>
            <dl dir="ltr" data-testid="csp" className="flex flex-col gap-2 font-mono text-sm">
              {directives.map((d) => {
                const [name = '', ...values] = d.split(/\s+/);
                return (
                  <div key={name}>
                    <dt className="text-accent-fg">{name}</dt>
                    <dd className="break-all text-muted">{values.join(' ')}</dd>
                  </div>
                );
              })}
            </dl>
          </>
        )}
      </section>

      <section className={card} aria-labelledby="v-offline">
        <h2 id="v-offline" className="mb-2 text-xl font-bold">{t('verify.sw.title')}</h2>
        <ul className="flex flex-col gap-1" data-testid="sw-status">
          <li data-testid="sw-state">
            {!worker.supported ? t('verify.sw.unsupported') : worker.controlling ? t('verify.sw.controlling') : worker.state ? t('verify.sw.activeNotControlling') : t('verify.sw.none')}
          </li>
          <li data-testid="sw-precache">{t('verify.sw.precached', { count: formatInt(worker.precached) })}</li>
          <li data-testid="net-state">{worker.online ? t('verify.net.online') : t('verify.net.offline')}</li>
        </ul>
      </section>

      <section className={card} aria-labelledby="v-steps">
        <h2 id="v-steps" className="mb-2 text-xl font-bold">{t('verify.steps.title')}</h2>
        <ol className="flex list-decimal flex-col gap-2 ps-6">
          {[1, 2, 3, 4, 5].map((n) => (
            <li key={n}>{t(`verify.steps.${n}`)}</li>
          ))}
        </ol>
      </section>
    </div>
  );
}
