import { expect, test, type Locator, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { atlas, hostedFixture, invitation } from './hosted-fixture';
import { handoff } from './hosted-native';

/** The gate pages (invitation, device approval): one heading, a narrow card, a code field. */
const sizes = [
	{ id: 'phone', width: 390, height: 844 },
	{ id: 'tablet', width: 834, height: 1112 },
	{ id: 'laptop', width: 1440, height: 900 }
] as const;
const cardMaximum = 480;
const touchTarget = 44;
test.setTimeout(60_000);

async function box(locator: Locator) {
	const found = await locator.boundingBox();
	if (!found) throw new Error('The element has no layout box.');
	return found;
}

/** The page's own h1 is the only heading in the main column. */
async function oneHeading(page: Page, title: string) {
	const main = page.locator('.hub-main');
	await expect(main.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
	await expect(main.getByRole('heading')).toHaveCount(1);
}

/** The card is narrow and centred, and the field and its button are touch-sized. */
async function narrowCard(page: Page, field: Locator, action: Locator) {
	const card = await box(page.locator('.hub-card').filter({ has: field }));
	expect(card.width).toBeLessThanOrEqual(cardMaximum);
	const viewport = page.viewportSize()!;
	expect(Math.abs(card.x + card.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(1);
	expect((await box(field)).height).toBeGreaterThanOrEqual(touchTarget);
	expect((await box(action)).height).toBeGreaterThanOrEqual(touchTarget);
}

/** The code field uses the same monospace face as the app's code text. */
async function monospaceField(field: Locator) {
	const faces = await field.evaluate((input) => {
		const probe = document.createElement('span');
		probe.style.fontFamily = 'var(--hx-font-family-code)';
		document.body.append(probe);
		const face = [getComputedStyle(input).fontFamily, getComputedStyle(probe).fontFamily];
		probe.remove();
		return face;
	});
	expect(faces[0]).toBe(faces[1]);
}

async function overflow(page: Page) {
	const extra = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(extra).toBe(0);
}

for (const size of sizes) {
	test(`the invitation page is one narrow gate at ${size.id}`, async ({ page }) => {
		await page.setViewportSize(size);
		await hostedFixture(page);
		await page.goto(`/invite/${atlas}/${invitation}`);
		await oneHeading(page, 'Join a shared project');
		const field = page.getByRole('textbox', { name: 'Invitation code', exact: true });
		const join = page.getByRole('button', { name: 'Join project', exact: true });
		await expect(field).toBeVisible();
		await expect(field).toHaveAttribute('autocomplete', 'one-time-code');
		await monospaceField(field);
		await narrowCard(page, field, join);
		await overflow(page);
	});

	test(`the device approval page is one narrow gate at ${size.id}`, async ({ page }) => {
		await page.setViewportSize(size);
		await hostedFixture(page);
		await page.goto(`/native/${handoff}`);
		await oneHeading(page, 'Connect a Harness device');
		const field = page.getByRole('textbox', {
			name: 'Code shown on your Harness device',
			exact: true
		});
		const approve = page.getByRole('button', { name: 'Approve this device', exact: true });
		await expect(field).toHaveAttribute('placeholder', 'ABCD-EFGH');
		await expect(field).toHaveAttribute('autocomplete', 'one-time-code');
		await monospaceField(field);
		await expect(page.getByText(/every shared project you can open, now and later/)).toBeVisible();
		await expect(page.getByText(/Never type a code\s+that someone sent you/)).toBeVisible();
		const roles = page.getByText(/writers\s+can\s+ask\s+agents\s+to\s+make\s+changes/);
		await expect(roles).toBeHidden();
		await page.getByText('What this allows', { exact: true }).click();
		await expect(roles).toBeVisible();
		await narrowCard(page, field, approve);
		await overflow(page);
	});
}

async function captureGate(page: Page, state: string) {
	const name =
		state +
		'-' +
		(await page.locator('html').getAttribute('data-theme')) +
		'-' +
		page.viewportSize()!.width;
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(Array.from(document.images, (image) => image.decode()));
	});
	await page.screenshot({
		maskColor: 'gray',
		path: test.info().outputPath(name + '.png'),
		animations: 'disabled',
		mask: state === 'emailwrong' ? [page.getByRole('textbox')] : []
	});
}

async function signInCard(page: Page, theme: 'dark' | 'light', mark: number) {
	const gate = page.getByRole('main', { name: 'Sign in to Harness' });
	const dark = theme === 'dark';
	await expect(gate).toHaveCSS('background-color', dark ? 'rgb(25, 25, 25)' : 'rgb(251, 250, 248)');
	await expect(gate.locator('.card')).toHaveCSS(
		'background-color',
		dark ? 'rgb(33, 33, 33)' : 'rgb(241, 240, 237)'
	);
	await expect(gate.locator('.logo')).toHaveCSS('width', mark + 'px');
	await expect(
		gate.getByRole('heading', { name: mark === 60 ? 'Harness Hub' : 'Confirm your email address' })
	).toBeVisible();
	await overflow(page);
}

for (const size of sizes) {
	for (const theme of ['dark', 'light'] as const) {
		test(`sign-in entry and email at ${size.id} in ${theme}`, async ({
			page,
			browserErrors,
			baseURL
		}) => {
			await page.setViewportSize(size);
			await chooseTheme(page, theme);
			const state = await hostedFixture(page, { signedIn: false });
			await page.goto('/projects');
			const google = page.getByRole('button', { name: 'Sign in with Google' });
			await expect(google).toBeVisible();
			await captureGate(page, 'signin');
			await signInCard(page, theme, 60);
			state.email.proof = { email: '••••••••', sent: false, expiresAt: null };
			await page.reload();
			const field = page.getByRole('textbox', { name: '8-digit code' });
			await expect(field).toBeDisabled();
			await expect(google).toHaveCount(0);
			await captureGate(page, 'email');
			await signInCard(page, theme, 44);
			await monospaceField(field);
			await page.getByRole('button', { name: 'Send code', exact: true }).click();
			await expect(page.getByRole('status')).toContainText('A code was sent');
			await expect(field).toBeEnabled();
			await captureGate(page, 'emailsent');
			await overflow(page);
			browserErrors.expectError({
				type: 'console',
				message: 'Failed to load resource: the server responded with a status of 400 (Bad Request)',
				source: new URL('/api/auth/email/verify', baseURL).href,
				reason: 'The synthetic code is deliberately invalid.'
			});
			await field.fill('0'.repeat(8));
			await page.getByRole('button', { name: 'Verify', exact: true }).click();
			await expect(page.getByRole('alert')).toContainText(/not right or has expired/);
			await captureGate(page, 'emailwrong');
			await overflow(page);
		});
	}
}
