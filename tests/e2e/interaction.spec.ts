import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { t } from '../../src/i18n';
import { expectClean, shortcutsReady, watch } from './helpers';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

// Windows clipboards store line breaks as CRLF.
const clipboard = async (page: Page): Promise<string> =>
  (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
const card = (page: Page, id: string) => page.locator(`[data-card-id="${id}"]`);
const valueOf = async (page: Page, id: string): Promise<string> => (await card(page, id).getByTestId('value').first().textContent()) ?? '';

test('copy button puts the visible value on the clipboard and announces it', async ({ page }) => {
  await page.goto('./');
  const shown = await valueOf(page, 'strong');
  await card(page, 'strong').getByRole('button', { name: t('action.copyCard', { title: t('generator.strong.title') }) }).click();
  expect(await clipboard(page)).toBe(shown);
  await expect(card(page, 'strong').getByRole('status')).toHaveText(t('status.copied'));
});

test('per-value copy works when a card shows several values', async ({ page }) => {
  await page.goto('g/pin/');
  await page.getByLabel(t('card.count')).fill('3');
  await expect(page.getByTestId('value')).toHaveCount(3);
  const second = await page.getByTestId('value').nth(1).textContent();
  await page.getByRole('button', { name: t('action.copyValue', { n: 2 }) }).click();
  expect(await clipboard(page)).toBe(second);
  const all = await page.getByTestId('value').allTextContents();
  await page.getByRole('button', { name: t('action.copyCard', { title: t('generator.pin.title') }) }).click();
  expect(await clipboard(page)).toBe(all.join('\n'));
});

test('screen-share mode hides values but copy still copies the real value', async ({ page }) => {
  await page.goto('./');
  const real = await valueOf(page, 'strong');
  await page.getByRole('button', { name: t('mask.toggle') }).click();
  await expect(page.getByRole('button', { name: t('mask.toggle') })).toHaveAttribute('aria-pressed', 'true');
  await expect(card(page, 'strong').getByTestId('tiles').first()).toHaveText('••••');
  expect(await page.locator('body').innerText()).not.toContain(real);
  await card(page, 'strong').getByRole('button', { name: t('action.copyCard', { title: t('generator.strong.title') }) }).click();
  expect(await clipboard(page)).toBe(real);

  await page.reload();
  await expect(card(page, 'strong').getByTestId('tiles').first()).toHaveText('••••');
  await page.getByRole('button', { name: t('mask.toggle') }).click();
  await expect(card(page, 'strong').getByTestId('tiles').first()).not.toHaveText('••••');
});

test('R regenerates all, C copies the focused card, both ignore typing fields', async ({ page }) => {
  await page.goto('./');
  const before = await valueOf(page, 'strong');
  await shortcutsReady(page, 'r', 'c');
  await page.keyboard.press('r');
  await expect.poll(() => valueOf(page, 'strong')).not.toBe(before);

  await card(page, 'uuid-v4').getByRole('button', { name: t('action.regenerate', { title: t('generator.uuid-v4.title') }) }).focus();
  const uuid = await valueOf(page, 'uuid-v4');
  await page.keyboard.press('c');
  await expect.poll(() => clipboard(page)).toBe(uuid);

  // Typing "r" in a field must not regenerate.
  await card(page, 'strong').locator('summary').click();
  const field = card(page, 'strong').getByLabel(t('param.length'));
  await field.focus();
  const stable = await valueOf(page, 'strong');
  await page.keyboard.press('r');
  expect(await valueOf(page, 'strong')).toBe(stable);
});

test('"/" and Ctrl+K focus search; Enter opens the best match; Escape clears', async ({ page }) => {
  await page.goto('./');
  const search = page.getByRole('combobox', { name: t('search.label') });
  await expect(search).toBeVisible();
  // The shortcut listener attaches just after the input renders, so retry the key until it takes.
  await expect(async () => {
    await page.keyboard.press('/');
    await expect(search).toBeFocused({ timeout: 500 });
  }).toPass();
  await page.keyboard.press('Escape');
  await expect(search).not.toBeFocused();
  await page.keyboard.press('Control+k');
  await expect(search).toBeFocused();

  await search.fill('jwt');
  const options = page.getByRole('listbox', { name: t('search.label') }).getByRole('option');
  // JWT secret, and the ASP.NET Core JWT signing key; the generic one ranks first.
  await expect(options).toHaveCount(2);
  await expect(options.first()).toHaveText(t('generator.jwt-secret.title'));
  await expect(options.nth(1)).toHaveText(t('generator.aspnet-signing-key.title'));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/g\/jwt-secret\/$/);

  await page.keyboard.press('/');
  await page.getByRole('combobox', { name: t('search.label') }).fill('zzzz');
  await expect(page.getByText(t('search.noResults', { query: 'zzzz' })).first()).toBeVisible();
});

test('board: add, reorder, remove, count and settings persist; values never do', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('[data-card-id]').first()).toBeVisible();
  const ids = async (): Promise<string[]> => page.locator('[data-card-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-card-id') ?? ''));
  const first = (await ids())[0] ?? '';
  expect(first).toBe('strong');

  const openMenu = (id: string) => card(page, id).getByRole('button', { name: t('action.more', { title: t(`generator.${id}.title`) }) }).click();

  await openMenu('strong');
  await page.getByRole('menuitem', { name: t('action.moveDown') }).click();
  expect((await ids())[1]).toBe('strong');
  await expect(card(page, 'strong').getByRole('button', { name: t('action.more', { title: t('generator.strong.title') }) })).toBeFocused();

  await openMenu('pin');
  await page.getByRole('menuitem', { name: t('action.removeFromBoard') }).click();
  expect(await ids()).not.toContain('pin');

  await page.getByRole('button', { name: t('action.addGenerator') }).click();
  await page.getByRole('button', { name: t('generator.ulid.title'), exact: true }).click();
  expect((await ids()).at(-1)).toBe('ulid');

  await card(page, 'ulid').locator('summary').click();
  await card(page, 'ulid').getByLabel(t('card.count')).fill('4');
  await expect(card(page, 'ulid').getByTestId('value')).toHaveCount(4);

  await card(page, 'strong').locator('summary').click();
  await card(page, 'strong').getByLabel(t('param.length')).fill('24');
  await expect.poll(async () => (await valueOf(page, 'strong')).length).toBe(24);

  const layout = await ids();
  const shownValues = await page.getByTestId('value').allTextContents();
  await page.reload();
  await expect(page.locator('[data-card-id]').first()).toBeVisible();
  expect(await ids()).toEqual(layout);
  await expect(card(page, 'ulid').getByTestId('value')).toHaveCount(4);
  expect((await valueOf(page, 'strong')).length).toBe(24);

  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  for (const v of shownValues) expect(stored).not.toContain(v);
  expect(page.url()).not.toMatch(/#/);
});

test('generator page keeps settings (not values) in the URL hash and restores them', async ({ page }) => {
  const w = await watch(page);
  await page.goto('g/wifi-password/#length=30&charset=symbols');
  await expect(page.getByTestId('value').first()).toBeVisible();
  expect((await page.getByTestId('value').first().textContent())?.length).toBe(30);
  await expect(page.getByLabel(t('param.length'))).toHaveValue('30');

  await page.getByLabel(t('param.length')).fill('12');
  await expect.poll(() => page.url()).toContain('length=12');
  const value = (await page.getByTestId('value').first().textContent()) ?? '';
  expect(page.url()).not.toContain(value);
  await page.getByRole('button', { name: t('action.addToBoard') }).click();
  await expect(page.getByText(t('status.onBoard'))).toBeVisible();
  await expect(page.getByRole('button', { name: t('action.addToBoard') })).toHaveCount(0);
  await expectClean(page, w);
});

test('invalid settings show a message instead of crashing', async ({ page }) => {
  await page.goto('g/custom-password/');
  for (const key of ['lower', 'upper', 'digits']) await page.getByLabel(t(`param.${key}`)).uncheck();
  await expect(page.getByRole('alert')).toHaveText(t('card.error'));
  await page.getByLabel(t('param.symbols')).check();
  await expect(page.getByTestId('value').first()).toBeVisible();
});

test('card menu: arrow keys move, Escape closes and returns focus, disabled ends', async ({ page }) => {
  await page.goto('./');
  const trigger = card(page, 'strong').getByRole('button', { name: t('action.more', { title: t('generator.strong.title') }) });
  await trigger.click();
  await expect(page.getByRole('menuitem', { name: t('action.moveUp') })).toBeDisabled();
  await expect(page.getByRole('menuitem', { name: t('action.moveDown') })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: t('action.removeFromBoard') })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('dragging a card handle onto another card reorders the board', async ({ page }) => {
  await page.goto('./');
  const ids = (): Promise<string[]> => page.locator('[data-card-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-card-id') ?? ''));
  await expect(page.locator('[data-card-id]').first()).toBeVisible();
  const before = await ids();
  const [first, , third] = before;
  await card(page, first ?? '').getByTestId('drag-handle').dragTo(card(page, third ?? ''));
  const after = await ids();
  expect(after[2]).toBe(first);
  expect([...after].sort()).toEqual([...before].sort());
  await page.reload();
  await expect(page.locator('[data-card-id]').first()).toBeVisible();
  expect(await ids()).toEqual(after);
});

test('passphrase default uses hyphens between words and PIN shows its caveat', async ({ page }) => {
  await page.goto('g/passphrase/');
  const value = (await page.getByTestId('value').first().textContent()) ?? '';
  expect(value).toMatch(/^[a-z]+(-[a-z]+){5}$/);
  expect(value).not.toContain('_');
  await page.goto('g/pin/');
  await expect(page.getByText(t('note.pin'))).toBeVisible();
});
