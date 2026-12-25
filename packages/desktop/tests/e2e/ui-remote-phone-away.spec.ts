import { expect, test, type Page } from '../../../../test/support/browserTest';
import { appBoard, captureBoardState, noSidewaysScroll, sent, tasks } from './app-board-fixture';
import { announce, home, made } from './ui-remote-phone-dialog';
import { remotePhoneFixture } from './ui-remote-phone-fixture';
import type { PhoneHost } from './ui-remote-phone-fixture.types';

/** SYNTHETIC. The Mac is asleep, closed or signed out: the phone is paired and cannot reach it. */
test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Lisbon' });
test.setTimeout(60_000);

/** SYNTHETIC `HarnessVault` plugin: it only counts how often it was opened. */
function installVaultPlugin() {
	const { Capacitor, __calls: calls } = window as unknown as PhoneHost;
	const names = ['open', 'pendingCount'];
	Capacitor.PluginHeaders.push({
		name: 'HarnessVault',
		methods: names.map((name) => ({ name, rtype: 'promise' }))
	});
	const other = Capacitor.nativePromise;
	Capacitor.nativePromise = async (plugin, method, input) => {
		if (plugin !== 'HarnessVault') return other(plugin, method, input);
		if (method === 'pendingCount') return { count: 0, paired: true, verified: false, stale: true };
		calls.push({ op: 'native.openVault' });
	};
}

/** From the next load on, the phone starts without its computer. */
const startAway = (page: Page) =>
	page.addInitScript(() => {
		(window as unknown as PhoneHost).__remotePhone.phone.state = 'offline';
	});
const unreached = (page: Page) => page.getByText('Could not reach your Mac.', { exact: true });
const question = (page: Page) =>
	page.getByRole('button', { name: 'Design canvas viewer', exact: true });

async function openVault(page: Page) {
	const tabs = page.getByRole('navigation', { name: 'Main tabs' });
	await tabs.locator('summary.hs-nav-item').click();
	await tabs.locator('button[data-action="vault"]').click();
}

test('a paired iPhone opens Home and the Vault while its Mac is away, and stays there', async ({
	page
}, info) => {
	await remotePhoneFixture(page, 'offline');
	await page.addInitScript(installVaultPlugin);
	await page.goto('/');
	await expect(home(page)).toBeVisible({ timeout: 30_000 });
	await expect(unreached(page)).toHaveCount(0);
	await noSidewaysScroll(page);
	await captureBoardState(page, info, 'away-no-copy');
	await openVault(page);
	expect(await made(page, 'native.openVault')).toHaveLength(1);
	for (const state of ['connecting', 'offline', 'connecting', 'online']) {
		await announce(page, state);
		await expect(home(page)).toBeVisible();
		await expect(page.getByRole('status').filter({ hasText: 'Loading Harness' })).toHaveCount(0);
	}
	await announce(page, 'revoked');
	await expect(home(page)).toHaveCount(0);
});

test('Home opens the saved copy while the Mac is away, and answers wait for the Mac', async ({
	page
}, info) => {
	await appBoard(page, 'phone');
	await tasks(page, 'phone').click();
	await expect(question(page)).toBeVisible({ timeout: 30_000 });
	await startAway(page);
	await page.goto('/');
	await expect(home(page)).toBeVisible();
	await captureBoardState(page, info, 'away-saved-copy');
	await tasks(page, 'phone').click();
	await expect(question(page)).toBeVisible();
	await page.getByRole('button', { name: 'Choose', exact: true }).first().click();
	const choice = page.getByRole('button', { name: /Grid of screens/ });
	await expect(choice).toBeVisible();
	await choice.click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Tracker did not accept the request.' })
	).toBeVisible();
	await captureBoardState(page, info, 'away-answer-refused');
	expect(await sent(page)).toEqual([]);
	const asked = (await made(page, 'native.request')).map((call) => call.method);
	expect(asked).not.toContain('homeChat');
	/** Back online, the question is read again and the same answer goes out once. */
	await announce(page, 'online');
	await choice.click();
	await expect.poll(async () => (await sent(page)).length).toBe(1);
	const methods = (await made(page, 'native.request')).map((call) => call.method);
	expect(methods.indexOf('homeSnapshot')).toBeGreaterThanOrEqual(0);
	expect(methods.indexOf('homeSnapshot')).toBeLessThan(methods.indexOf('homeChat'));
});
