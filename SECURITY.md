# Security policy

secretgen generates passwords and secrets, so a security bug is taken seriously.

## Reporting a vulnerability

Please report it **privately** through GitHub security advisories:

<https://github.com/msayed/secretgen/security/advisories/new>

Do not open a public issue or pull request for a vulnerability. The same address is published in
[`/.well-known/security.txt`](https://secretgen.dev/.well-known/security.txt).

Useful details: what you found, the page or file, steps to reproduce, the browser and version, and the impact
you expect. A proof of concept helps. English or Arabic is fine.

## What counts

- Weak or biased randomness, or anything that makes a generated value predictable.
- A generated value leaving the page: in a request, the URL, storage, a log, or a clipboard side effect.
- Any request to an origin other than the site's own, including third-party fonts, scripts or analytics.
- Ways around the Content Security Policy: unhashed inline code, `unsafe-inline`, `unsafe-eval`, a missing policy.
- A service-worker or update problem that could leave users on a stale or tampered build.

Out of scope: a compromised device or browser, malicious browser extensions, and shoulder surfing. Screen-share
mode only hides values on screen.

## Supported versions

Only the latest release, which is what `https://secretgen.dev` serves. The app updates itself, so there is no
older version to patch.

## What to expect

Reports are handled on a best-effort basis by volunteers. We will acknowledge the report in the advisory, fix
confirmed issues in the next release, and credit you if you wish.
