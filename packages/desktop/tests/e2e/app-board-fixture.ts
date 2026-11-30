import type { Page } from '@playwright/test';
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

function installSample([surface, home, delayedCard]: [
	AppSurface,
	OwnerHomeSnapshot | null,
	string?
]) {
	const host = window as unknown as Record<string, never> & {
		harness?: Record<string, unknown>;
		__remotePhone?: { computer: Record<string, unknown> };
		__sample: SampleCall[];
	};
	host.__sample = [];
	const computer = surface === 'mac' ? host.harness! : host.__remotePhone!.computer;
	const reveal = home?.liveOverview?.board?.cards.find((card) => card.row.itemId === delayedCard);
	let showFullCard = !reveal;
	let finishAnswer: (() => void) | undefined;
	addEventListener('mock-board-refresh', () => {
		showFullCard = true;
		dispatchEvent(new Event('focus'));
	});
	addEventListener('mock-board-receipt', () => finishAnswer?.());
	computer.homeSnapshot = async () => {
		if (!home) throw new Error('MOCK: this computer does not answer.');
		const snapshot = structuredClone(home);
		const board = snapshot.liveOverview?.board;
		if (board && !showFullCard)
			board.cards = board.cards.filter((card) => card.row.itemId !== delayedCard);
		if (board && showFullCard && reveal)
			board.cards.find((card) => card.row.itemId === delayedCard)!.row.title += ' (live row)';
		return snapshot;
	};
	computer.homeChat = async (input: { id: string }) => {
		host.__sample.push({ method: 'homeChat', input });
		if (delayedCard) await new Promise<void>((resolve) => (finishAnswer = resolve));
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
		delayedCard?: string;
	} = {}
) {
	const { scheme = 'light', answers = true, state = 'online', delayedCard } = options;
	await page.setViewportSize(sizes[surface]);
	await chooseTheme(page, scheme);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	if (surface === 'mac') await projectFixture(page);
	else await remotePhoneFixture(page, state);
	await page.clock.setFixedTime(sampleClock);
	await page.addInitScript(installSample, [surface, answers ? sampleHome() : null, delayedCard] as [
		AppSurface,
		OwnerHomeSnapshot | null,
		string?
	]);
	await page.goto('/');
}

export const sent = (page: Page) =>
	page.evaluate(() => (window as unknown as { __sample: SampleCall[] }).__sample);
