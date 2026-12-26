import { expect, test } from '../../../../test/support/browserTest';
import { atlas, hostedFixture } from './hosted-fixture';
import { handoff, userCode } from './hosted-native';

const field = { name: 'Type the code it shows', exact: true };
const approve = { name: 'Approve', exact: true };

test('the approval page names what is asked, and takes the typed code in a body, never an address', async ({
	page,
	browserErrors,
	baseURL
}) => {
	browserErrors.expectError({
		type: 'console',
		message: 'Failed to load resource: the server responded with a status of 400 (Bad Request)',
		source: new URL(`/api/auth/native/approve`, baseURL).href,
		reason: 'Deliberately submitting the wrong device approval code verifies rejection.'
	});
	const state = await hostedFixture(page, { signedIn: false });
	await page.goto(`/native/${handoff}`);
	await expect(page.getByRole('heading', { name: 'Connect a Harness device' })).toBeVisible();
	await expect(page.getByRole('textbox')).toHaveCount(0);
	await page.getByRole('button', { name: 'Sign in with Google' }).click();
	await expect(page.getByText('every shared project you can open, now and later')).toBeVisible();
	await expect(page.getByText(/Never type a code\s+that someone sent you/)).toBeVisible();
	await page.getByText('What this allows', { exact: true }).click();
	await expect(page.getByText(/writers\s+can\s+ask\s+agents\s+to\s+make\s+changes/)).toBeVisible();
	if (process.env.TAKE_SCREENSHOT === 'true') {
		await page.evaluate(() => document.fonts.ready);
		await page.screenshot({
			path: `/tmp/harness-google-native-approval-${process.env.SCREENSHOT_LABEL ?? 'proof'}.png`,
			fullPage: true
		});
	}
	const approvals = () => state.calls.filter((call) => call.path.endsWith('/native/approve'));
	expect(approvals()).toEqual([]);
	await page.getByRole('textbox', field).fill('wxyz-2222');
	await page.getByRole('button', approve).click();
	await expect(page.getByRole('alert')).toContainText(/does not match\. 2 tries left/);
	await page.getByRole('textbox', field).fill(` ${userCode.toLowerCase()} `);
	await page.getByRole('button', approve).click();
	await expect(page.getByRole('heading', { name: 'Connected' })).toBeVisible();
	await expect(page.getByRole('textbox')).toHaveCount(0);
	expect(approvals().map((call) => call.body)).toEqual([
		{ handoffId: handoff, userCode: 'WXYZ-2222' },
		{ handoffId: handoff, userCode }
	]);
	expect(page.url()).not.toContain(userCode);
	expect(state.calls.filter((call) => JSON.stringify(call.query).includes(userCode))).toEqual([]);
	expect(state.calls.filter((call) => call.path.includes(userCode))).toEqual([]);
});

test('a request for one project names that project', async ({ page }) => {
	await hostedFixture(page, { native: { status: 'pending', resource: `project:${atlas}` } });
	await page.goto(`/native/${handoff}`);
	await expect(page.getByText('the project “Atlas” only')).toBeVisible();
	await expect(page.getByRole('button', approve)).toBeDisabled();
});

test('checking and retrying a failed read never submit an approval', async ({ page }) => {
	const state = await hostedFixture(page);
	let release!: () => void;
	const pending = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(
		'**/api/auth/native/poll',
		async (route) => {
			await pending;
			await route.fulfill({ status: 200, body: 'unreadable' });
		},
		{ times: 1 }
	);
	try {
		await page.goto(`/native/${handoff}`);
		await expect(
			page.getByRole('status').filter({ hasText: 'Checking this device' })
		).toBeVisible();
		await expect(page.getByRole('textbox')).toHaveCount(0);
	} finally {
		release();
	}
	await expect(page.getByRole('heading', { name: 'Sign-in could not load' })).toBeVisible();
	await expect(page.getByRole('textbox')).toHaveCount(0);
	await page.getByRole('button', { name: 'Try again' }).click();
	await expect(page.getByRole('heading', { name: 'Connect this device?' })).toBeVisible();
	await expect(page.getByRole('textbox', field)).toHaveValue('');
	expect(state.calls.some((call) => /native\/(approve|refuse)$/.test(call.path))).toBe(false);
});

test('an expired request offers nothing to approve', async ({ page }) => {
	const state = await hostedFixture(page, { native: { status: 'expired', resource: 'projects' } });
	await page.goto(`/native/${handoff}`);
	await expect(page.getByText('The code has expired')).toBeVisible();
	await expect(page.getByText(/A code works once, for 5 minutes/)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Open Harness Hub' })).toHaveAttribute('href', '/');
	await expect(page.getByRole('textbox')).toHaveCount(0);
	expect(state.calls.filter((call) => call.path.endsWith('/native/approve'))).toEqual([]);
});

test('an open request shows its warnings, the name as plain text, and nothing inside a frame', async ({
	page,
	baseURL
}) => {
	await hostedFixture(page, { deviceName: '<b>x</b>' });
	await page.goto(`/native/${handoff}`);
	await expect(page.getByRole('heading', { name: 'Connect <b>x</b>?' })).toBeVisible();
	await expect(
		page.getByText(/every shared project you can open, now and later as \S+@/)
	).toBeVisible();
	await expect(page.getByText('The device gave itself this name.')).toBeVisible();
	await expect(page.getByText(/Never type a code\s+that someone sent you/)).toBeVisible();
	await expect(page.getByRole('button', approve)).toBeDisabled();
	await page.getByRole('textbox', field).fill('WXYZ-234');
	await expect(page.getByRole('button', approve)).toBeDisabled();
	// The Hub refuses any frame by header. Without it, the page's own guard still offers nothing.
	const direct = await page.request.get(`/native/${handoff}`);
	expect(direct.headers()['x-frame-options']).toBe('DENY');
	// The dev server's live-reload socket cannot open from a re-served page.
	await page.routeWebSocket(/token=/, () => {});
	await page.route(`**/native/${handoff}`, async (route) => {
		const response = await route.fetch();
		const headers = response.headers();
		delete headers['x-frame-options'];
		delete headers['content-security-policy'];
		await route.fulfill({ response, headers });
	});
	await page.route('**/framer', (route) =>
		route.fulfill({
			contentType: 'text/html',
			body: `<iframe src="${baseURL}/native/${handoff}" style="width:600px;height:700px"></iframe>`
		})
	);
	await page.goto('/framer');
	const framed = page.frameLocator('iframe');
	await expect(framed.getByText('Open this page in its own browser tab')).toBeVisible();
	await expect(framed.getByRole('button', approve)).toHaveCount(0);
	await expect(framed.getByRole('button', { name: 'Refuse', exact: true })).toHaveCount(0);
});

test('Refuse asks the server once, and leaves nothing to approve', async ({ page }) => {
	const state = await hostedFixture(page, { deviceName: 'Ada’s phone' });
	await page.goto(`/native/${handoff}`);
	await page.getByRole('button', { name: 'Refuse', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Not connected', exact: true })).toBeVisible();
	await expect(page.getByRole('textbox')).toHaveCount(0);
	await expect(page.getByRole('button')).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Open Harness Hub' })).toHaveAttribute('href', '/');
	const sent = state.calls.filter((call) => /native\/(approve|refuse)$/.test(call.path));
	expect(sent.map(({ path, body }) => [path, body])).toEqual([
		['/api/auth/native/refuse', { handoffId: handoff }]
	]);
});

test('three wrong codes close the request', async ({ page, browserErrors, baseURL }) => {
	for (let attempt = 1; attempt <= 3; attempt += 1)
		browserErrors.expectError({
			type: 'console',
			message: 'Failed to load resource: the server responded with a status of 400 (Bad Request)',
			source: new URL(`/api/auth/native/approve`, baseURL).href,
			reason: 'Three wrong device codes in a row.'
		});
	await hostedFixture(page);
	await page.goto(`/native/${handoff}`);
	for (const left of [/2 tries left/, /1 try left/]) {
		await page.getByRole('textbox', field).fill('WXYZ-2222');
		await page.getByRole('button', approve).click();
		await expect(page.getByRole('alert')).toContainText(left);
	}
	await page.getByRole('button', approve).click();
	await expect(page.getByRole('heading', { name: 'Wrong three times', exact: true })).toBeVisible();
	await expect(page.getByRole('textbox')).toHaveCount(0);
	await expect(page.getByRole('button')).toHaveCount(0);
});

test('one approved project is not called all of your tasks', async ({ page }) => {
	await hostedFixture(page, { native: { status: 'pending', resource: `project:${atlas}` } });
	await page.goto(`/native/${handoff}`);
	await page.getByRole('textbox', field).fill(userCode);
	await page.getByRole('button', approve).click();
	await expect(page.getByRole('heading', { name: 'Connected', exact: true })).toBeVisible();
	await expect(page.getByText('can now open the project “Atlas” only.')).toBeVisible();
	await expect(page.getByText('your tasks')).toHaveCount(0);
});

test('a long device name stays inside the card on a phone', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await hostedFixture(page, { deviceName: 'W'.repeat(80) });
	await page.goto(`/native/${handoff}`);
	const title = page.getByRole('heading', { name: /^Connect W+\?$/ });
	await expect(title).toBeVisible();
	const over = await title.evaluate((node) => {
		const card = node.parentElement!;
		return [node.scrollWidth - node.clientWidth, card.scrollWidth - card.clientWidth];
	});
	expect(over).toEqual([0, 0]);
	const extra = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(extra).toBe(0);
});

test('the sign-in step and the return step keep their narrow centred card', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	const state = await hostedFixture(page, { signedIn: false });
	const gate = page.locator('.gate');
	await page.goto(`/native/${handoff}`);
	await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
	await expect(gate).toHaveCSS('display', 'grid');
	await expect(gate).toHaveCSS('text-align', 'center');
	state.signedIn = true;
	await page.goto(`/native/${handoff}?return=1`);
	await expect(page.getByRole('button', { name: 'Continue to Harness' })).toBeVisible();
	const card = (await page.locator('.gate-card').boundingBox())!;
	expect(card.width).toBeLessThanOrEqual(480);
	expect(Math.abs(card.x + card.width / 2 - 720)).toBeLessThanOrEqual(1);
});
