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
	computer.homeChat = async (input: { id: string; text: string; agentId?: string }) => {
		host.__sample.push({ method: 'homeChat', input });
		const transcript = home?.cosTranscript;
		if (!transcript || input.agentId !== 'cos') return { id: input.id, status: 'sent' };
		const at = new Date().toISOString();
		const messageId = 'mockcos123-0123abcd';
		transcript.entries.push(
			{
				id: '00000000-0000-4000-8000-000000000002',
				kind: 'daniel',
				at,
				messageId,
				text: input.text
			},
			{
				id: '00000000-0000-4000-8000-000000000003',
				kind: 'assistant',
				at,
				text: '**Yes**, I received your message.'
			}
		);
		return { id: input.id, status: 'sent', messageId };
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
		home?: OwnerHomeSnapshot;
	} = {}
) {
	const { scheme = 'light', answers = true, state = 'online', home = sampleHome() } = options;
	await page.setViewportSize(sizes[surface]);
	await chooseTheme(page, scheme);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	if (surface === 'mac') await projectFixture(page);
	else await remotePhoneFixture(page, state);
	await page.clock.setFixedTime(sampleClock);
	await page.addInitScript(installSample, [surface, answers ? home : null] as [
		AppSurface,
		OwnerHomeSnapshot | null
	]);
	await page.goto('/');
}

export const sent = (page: Page) =>
	page.evaluate(() => (window as unknown as { __sample: SampleCall[] }).__sample);
