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
	await expect(page.getByRole('alert')).toContainText(/wrong, expired or already used/);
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

test('an expired request offers nothing to approve', async ({ page }) => {
	const state = await hostedFixture(page, { native: { status: 'expired', resource: 'projects' } });
	await page.goto(`/native/${handoff}`);
	await expect(page.getByText('The code has expired')).toBeVisible();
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
