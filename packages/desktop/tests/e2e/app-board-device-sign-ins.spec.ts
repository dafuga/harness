import { join } from 'node:path';
import { expect, test } from '../../../../test/support/browserTest';
import {
	mockDeviceCode,
	mockDeviceSignIn,
	mockNpmApproval,
	mockNpmSignIn
} from '../../../../test/support/deviceSignInFixture';
import { appBoard, sent } from './app-board-fixture';
import { sampleClock, sampleHome } from './app-board-sample';

for (const surface of ['mac', 'phone'] as const) {
	test(`MOCK ${surface} Home shows provider status and requests a target login`, async ({
		page
	}) => {
		const home = sampleHome();
		const machine = home.liveOverview?.machines[0];
		if (!machine) throw new Error('Expected a computer in the Home fixture');
		machine.providerSignIns = [
			{
				provider: 'github',
				status: 'missing',
				checkedAt: new Date(sampleClock).toISOString(),
				canStart: true
			},
			{ provider: 'claude', status: 'signed-in', checkedAt: new Date(sampleClock).toISOString() }
		];
		machine.signIns = [mockDeviceSignIn(sampleClock), mockNpmSignIn(sampleClock)];
		await appBoard(page, surface, { home, deviceLogin: true });
		const row = page
			.getByRole('list', { name: 'Computers' })
			.getByRole('listitem')
			.filter({ has: page.getByText('GitHub CLI', { exact: true }) });
		await expect(row).toContainText(/Claude Code\s*Signed in/, { timeout: 15_000 });
		await expect(row).toContainText(mockDeviceCode);
		const providerControl = surface === 'phone' ? 'button' : 'link';
		await expect(row.getByRole(providerControl, { name: 'Log in to Codex' })).toBeVisible();
		const approval = page.getByRole(providerControl, { name: 'Approve login to npm CLI' });
		if (surface === 'phone') {
			await page
				.getByRole('button', { name: /Needs you/i })
				.first()
				.click();
			await approval.click();
			await expect
				.poll(() => sent(page))
				.toContainEqual({
					method: 'openProviderApproval',
					input: { url: mockNpmApproval }
				});
		} else {
			await expect(approval).toHaveAttribute('href', mockNpmApproval);
		}
		const indicator = page.getByRole('button', { name: 'Login approvals (2)' });
		await indicator.click();
		const pending = page.getByRole('dialog', { name: 'Login requests' });
		await expect(
			pending.getByRole(providerControl, { name: 'Approve login to npm CLI' })
		).toBeVisible();
		const screenshot = process.env.HEADLESS_RUN_ARTIFACTS;
		if (screenshot)
			await page.screenshot({ path: join(screenshot, `login-indicator-${surface}.png`) });
		await pending.getByRole('button', { name: 'Close' }).click();
		await expect(indicator).toBeFocused();
		const artifacts = process.env.HEADLESS_RUN_ARTIFACTS;
		if (artifacts) await page.screenshot({ path: join(artifacts, `device-login-${surface}.png`) });
		await row.getByRole('button', { name: 'Log in to GitHub CLI' }).click();
		await expect
			.poll(() => sent(page))
			.toContainEqual(
				expect.objectContaining({
					method: 'homeDeviceLogin',
					input: expect.objectContaining({ node: machine.name, provider: 'github' })
				})
			);
	});
}
