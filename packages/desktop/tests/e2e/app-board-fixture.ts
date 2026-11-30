import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import type { AppSurface, SampleCall } from './app-board-fixture.types';
import { sampleClock, sampleHome } from './app-board-sample';
import { projectFixture } from './ui-project-fixture';
import { remotePhoneFixture } from './ui-remote-phone-fixture';
import type { OwnerHomeSnapshot } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';

/**
 * MOCK MODE. The built renderer believes it runs in the Mac app or the iPhone app, and the one
 * computer it reads answers with made-up work. Nothing leaves the page, and every page it draws
 * wears a MOCK badge. Fixtures live only in tests, so no shipped app can turn this on.
 */
export const sizes = { mac: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };

export type { AppSurface, SampleCall };

const phoneSafeAreaTop = 62;

export async function emulatePhoneSafeArea(page: Page) {
	const session = await page.context().newCDPSession(page);
	await session.send('Emulation.setSafeAreaInsetsOverride', {
		insets: { top: phoneSafeAreaTop, bottom: 34 }
	});
	await expect(page.locator('body')).toHaveCSS('padding-top', `${phoneSafeAreaTop}px`);
}

export async function expectClearOfPhoneStatusBar(control: Locator) {
	await expect(control).toBeVisible();
	const bounds = (await control.boundingBox())!;
	expect
		.soft(bounds.y, 'Control clears the iPhone top safe area')
		.toBeGreaterThanOrEqual(phoneSafeAreaTop);
}

export async function captureBoardState(page: Page, info: TestInfo, state: string) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all([...document.images].map((image) => image.decode()));
	});
	const label = process.env.SCREENSHOT_LABEL ?? 'run';
	await page.screenshot({ path: info.outputPath(`${label}-${state}.png`) });
}

export async function noSidewaysScroll(page: Page) {
	const [wide, view] = await page.evaluate(() => [
		document.documentElement.scrollWidth,
		document.documentElement.clientWidth
	]);
	expect(wide).toBeLessThanOrEqual(view);
}

/** A finger moving sideways across the cards. */
export async function swipe(page: Page, from: number, to: number) {
	const cards = page.locator('.hb-columns');
	const box = (await cards.boundingBox())!;
	for (const [type, x] of [
		['pointerdown', from],
		['pointerup', to]
	] as const)
		await cards.dispatchEvent(type, {
			pointerId: 7,
			pointerType: 'touch',
			isPrimary: true,
			clientX: x,
			clientY: box.y + 40,
			bubbles: true
		});
}

export const tasks = (page: Page, surface: AppSurface) =>
	page
		.getByRole('navigation', { name: surface === 'phone' ? 'Main tabs' : 'Pages' })
		.getByRole('button', { name: /^Tasks/ });

export async function checkPhoneAgentsTabChat(page: Page, info: TestInfo) {
	const tabs = page.getByRole('navigation', { name: 'Main tabs' });
	await tabs.getByRole('button', { name: 'Agents', exact: true }).click();
	await page
		.getByRole('button', { name: /^Open chat with / })
		.first()
		.click();
	const chat = page.getByRole('complementary', { name: / chat$/ });
	await expect(chat).toBeVisible();
	await captureBoardState(page, info, 'agents-tab-chat');
	await expectClearOfPhoneStatusBar(chat.getByRole('heading', { level: 2 }));
	await expectClearOfPhoneStatusBar(chat.getByRole('button', { name: /^Close / }));
}

export async function checkPhoneTaskDetail(page: Page, info: TestInfo) {
	await page
		.getByRole('region', { name: 'Waiting', exact: true })
		.locator('.hb-open')
		.first()
		.click();
	const detail = page.getByRole('dialog').filter({ has: page.locator('.hb-detail') });
	const close = detail.getByRole('button', { name: 'Close viewer', exact: true });
	await expect(detail).toBeVisible();
	await captureBoardState(page, info, 'task-detail');
	await expectClearOfPhoneStatusBar(detail.getByRole('heading', { level: 2 }).first());
	await expectClearOfPhoneStatusBar(close);
	await close.click();
}

function installSample([surface, home]: [AppSurface, OwnerHomeSnapshot | null]) {
	const host = window as unknown as Record<string, never> & {
		harness?: Record<string, unknown>;
		__remotePhone?: { computer: Record<string, unknown> };
		__sample: SampleCall[];
	};
	host.__sample = [];
	const computer = surface === 'mac' ? host.harness! : host.__remotePhone!.computer;
	computer.homeSnapshot = async () => {
		if (!home) throw new Error('MOCK: this computer does not answer.');
		return structuredClone(home);
	};
	computer.homeChat = async (input: { id: string }) => {
		host.__sample.push({ method: 'homeChat', input });
		return { id: input.id, status: 'sent' };
	};
	if (surface === 'mac')
		computer.hostedStatus = async () => ({
			configured: true,
			state: 'signed-in',
			actor: { id: 'google:mock', name: 'Owner', email: 'owner@example.invalid' }
		});
	const badge = () => {
		const mark = document.createElement('div');
		mark.textContent = 'MOCK DATA';
		mark.setAttribute('data-mock-badge', '');
		mark.style.cssText =
			'position:fixed;z-index:2147483647;left:50%;top:2px;transform:translateX(-50%);' +
			'padding:1px 8px;border-radius:99px;background:#b3261e;color:#fff;' +
			'font:700 10px/14px system-ui;pointer-events:none';
		document.body.append(mark);
	};
	addEventListener('DOMContentLoaded', badge);
	console.info('MOCK: sample Home data; no computer, relay or Tracker is contacted.');
}

export async function appBoard(
	page: Page,
	surface: AppSurface,
	options: {
		scheme?: 'light' | 'dark';
		answers?: boolean;
		state?: string;
		viewport?: { width: number; height: number };
		home?: OwnerHomeSnapshot;
	} = {}
) {
	const { scheme = 'light', answers = true, state = 'online', viewport, home } = options;
	await page.setViewportSize(viewport ?? sizes[surface]);
	await chooseTheme(page, scheme);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	if (surface === 'mac') await projectFixture(page);
	else await remotePhoneFixture(page, state);
	await page.clock.setFixedTime(sampleClock);
	const snapshot = answers ? (home ?? sampleHome()) : null;
	await page.addInitScript(installSample, [surface, snapshot] as [
		AppSurface,
		OwnerHomeSnapshot | null
	]);
	await page.goto('/');
}

export async function openBoardProjects(page: Page, surface: AppSurface) {
	const phone = surface === 'phone';
	const navigation = page.getByRole('navigation', { name: phone ? 'Main tabs' : 'Pages' });
	if (phone) await navigation.locator('[aria-label="More"], summary:not([aria-label])').click();
	await navigation.getByRole('button', { name: 'Projects', exact: true }).click();
	await page.getByRole('button', { name: 'Open projects', exact: true }).click();
}

export async function expectScheduledChat(page: Page, info: TestInfo) {
	const dialog = page.getByRole('dialog', { name: 'Scheduled', exact: true });
	const title = 'Nightly browser tests';
	const row = dialog.getByRole('button', { name: title, exact: true });
	const chat = page.getByRole('dialog', { name: 'Chief of Staff', exact: true });
	await page
		.getByRole('navigation', { name: 'Pages' })
		.getByRole('button', { name: 'Scheduled' })
		.click();
	for (const [width, height] of [
		[1440, 900],
		[920, 900],
		[390, 844]
	]) {
		await page.setViewportSize({ width, height });
		await page.getByRole('button', { name: 'Open scheduled', exact: true }).click();
		await row.click();
		await captureBoardState(page, info, `scheduled-chat-${width}`);
		await expect(chat.getByLabel('Attached item')).toHaveText(`About ${title}`);
		const message = `Can we move the ${width} review?`;
		await chat.getByRole('textbox', { name: 'Message Chief of Staff' }).fill(message);
		await chat.getByRole('button', { name: 'Send', exact: true }).click();
		await expect
			.poll(async () => await sent(page))
			.toContainEqual({
				method: 'homeChat',
				input: expect.objectContaining({
					agentId: 'cos',
					itemId: 'cos',
					kind: 'message',
					text: expect.stringContaining(`${message}\n\nAttached Hub item: ${title} (scheduled-0)`)
				})
			});
		await expect(chat.getByText(/Stored in Tracker/)).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(chat).toBeHidden();
		await expect(row).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
	}
	await page.setViewportSize(sizes.mac);
}

export const sent = (page: Page) =>
	page.evaluate(() => (window as unknown as { __sample: SampleCall[] }).__sample);
