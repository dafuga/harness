import { join } from 'node:path';
import { expect, test, type Page } from '../../../../test/support/browserTest';
import {
	mockDeviceCode,
	mockDevicePage,
	mockDeviceSignIn,
	mockNpmApproval,
	mockNpmSignIn
} from '../../../../test/support/deviceSignInFixture';
import { recordedTracker, seedComputerWork } from '../../test/support/recordedTracker';
import { linkedComputersFixture } from './linked-computers-fixture';
import { macAnswer, productionHome } from './hub-home-live-fixture';

const sizes = [
	['desktop', { width: 1440, height: 900 }],
	['tablet', { width: 834, height: 1194 }],
	['phone', { width: 390, height: 844 }]
] as const;
test.setTimeout(90_000);

for (const [device, size] of sizes) {
	test(`MOCK linked Home displays and expires the computer sign-in at ${device} width`, async ({
		page,
		context
	}) => {
		const tracker = recordedTracker();
		seedComputerWork(tracker);
		const now = Date.parse(tracker.recordedAt);
		const home = await macAnswer(tracker);
		const machine = home.liveOverview.machines.find((entry) => entry.name === 'dcnuc3')!;
		const pending = mockDeviceSignIn(now);
		await page.setViewportSize(size);
		await productionHome(page);
		machine.providerSignIns = [
			{ provider: 'codex', status: 'missing', checkedAt: tracker.recordedAt, canStart: true },
			{ provider: 'claude', status: 'signed-in', checkedAt: tracker.recordedAt }
		];
		const intents: unknown[] = [];
		await linkedComputersFixture(page, () => home, {
			deviceLogin(intent) {
				intents.push(intent);
				machine.signIns = [pending];
				return true;
			}
		});
		await page.clock.setFixedTime(now);
		await page.addInitScript(markMockHome);
		await context.route(mockDevicePage, (route) =>
			route.fulfill({ body: 'MOCK provider approval page' })
		);
		await page.goto('/');
		const row = page
			.getByRole('list', { name: 'Computers' })
			.getByRole('listitem')
			.filter({ hasText: /dcnuc3/i });
		const start = row.getByRole('button', { name: 'Log in to Codex' });
		const login = row.getByRole('link', { name: 'Log in to Codex' });
		await expect(row).toBeVisible({ timeout: 15_000 });
		await expect(login).toHaveCount(0);
		await expect(start).toBeVisible();
		await expect(row).toContainText(/Claude Code\s*Signed in/);
		await capture(page, `before-${device}`);
		await start.click();
		await expect
			.poll(() => intents)
			.toEqual([expect.objectContaining({ node: 'dcnuc3', provider: 'codex' })]);
		await expect(login).toBeVisible({ timeout: 10_000 });
		await expect(page.getByRole('button', { name: 'Login approvals (1)' })).toBeVisible();
		await expect(row).toContainText(/Codex\s*Waiting/);
		await expect(row).toContainText(mockDeviceCode);
		await expect(row.getByRole('button')).toHaveCount(1);
		await expect(page.getByRole('link', { name: 'Log in to Codex' })).toHaveCount(1);
		await capture(page, `waiting-${device}`);
		const [approval] = await Promise.all([page.waitForEvent('popup'), login.click()]);
		await expect(approval.locator('body')).toHaveText('MOCK provider approval page');
		await approval.close();
		await expect(login).toBeVisible();
		await page.clock.setFixedTime(Date.parse(pending.expiresAt));
		await expect(row).toContainText(/Codex\s*Expired/);
		await expect(login).toHaveCount(0);
		await expect(row.getByText(mockDeviceCode)).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Login approvals (1)' })).toHaveCount(0);
		await capture(page, `expired-${device}`);
	});
}

function markMockHome() {
	addEventListener('DOMContentLoaded', () => {
		const mark = document.createElement('div');
		mark.textContent = 'MOCK DATA';
		console.info('MOCK: Hub sign-in and linked Tracker use deterministic fixtures.');
		mark.style.cssText =
			'position:fixed;z-index:9999;top:4px;left:50%;transform:translateX(-50%);background:#9d2424;color:white;padding:2px 8px;border-radius:8px;';
		document.body.append(mark);
	});
}

async function capture(page: Page, state: string) {
	const folder = process.env.HEADLESS_RUN_ARTIFACTS;
	if (folder)
		await page.screenshot({ path: join(folder, `hub-device-login-${state}.png`), fullPage: true });
}

test('MOCK displays one npm request in both surfaces and clears both actions on readback', async ({
	page,
	context
}) => {
	const tracker = recordedTracker();
	seedComputerWork(tracker);
	const now = Date.parse(tracker.recordedAt);
	const home = await macAnswer(tracker);
	const machine = home.liveOverview.machines.find((entry) => entry.name === 'dcnuc3')!;
	const request = mockNpmSignIn(now);
	machine.signIns = [request];
	await page.setViewportSize({ width: 1440, height: 900 });
	await productionHome(page, () => home);
	await page.clock.setFixedTime(now);
	await page.addInitScript(markMockHome);
	await context.route(mockNpmApproval, (route) => route.fulfill({ body: 'MOCK npm login' }));
	await page.goto('/projects');
	const indicator = page.getByRole('button', { name: 'Login approvals (1)' });
	await expect(indicator).toBeVisible({ timeout: 15_000 });
	await indicator.click();
	const dialog = page.getByRole('dialog', { name: 'Login requests' });
	await expect(dialog.getByRole('link', { name: 'Approve login to npm CLI' })).toHaveAttribute(
		'href',
		mockNpmApproval
	);
	await capture(page, 'global-indicator');
	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect(indicator).toBeFocused();
	await page.goto('/');
	const approve = page.getByRole('link', { name: 'Approve login to npm CLI' });
	const login = page.getByRole('link', { name: 'Log in to npm CLI' });
	await expect(login).toHaveAttribute('href', mockNpmApproval, { timeout: 15_000 });
	await expect(approve).toBeVisible();
	await capture(page, 'npm-approval');
	const [popup] = await Promise.all([page.waitForEvent('popup'), approve.click()]);
	await expect(popup.locator('body')).toHaveText('MOCK npm login');
	await popup.close();
	await expect(approve).toBeVisible();
	machine.signIns = [
		{
			id: request.id,
			provider: 'npm',
			itemId: request.itemId,
			expiresAt: request.expiresAt,
			state: 'approved',
			settledAt: new Date(now).toISOString()
		}
	];
	await page.reload();
	await expect(page.getByText('Approved', { exact: true })).toBeVisible({ timeout: 15_000 });
	await expect(approve).toHaveCount(0);
	await expect(login).toHaveCount(0);
	await expect(indicator).toHaveCount(0);
	await capture(page, 'npm-approved');
});
