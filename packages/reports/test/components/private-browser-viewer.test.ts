import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import PrivateBrowserBar from '../../src/components/projects-sessions/hub-home/PrivateBrowserBar.svelte';
import PrivateBrowserCover from '../../src/components/projects-sessions/hub-home/PrivateBrowserCover.svelte';
import PrivateBrowserPanel from '../../src/components/projects-sessions/hub-home/PrivateBrowserPanel.svelte';
import PrivateBrowserScreen from '../../src/components/projects-sessions/hub-home/PrivateBrowserScreen.svelte';
import PrivateBrowserTyping from '../../src/components/projects-sessions/hub-home/PrivateBrowserTyping.svelte';
import PrivateBrowserViewer from '../../src/components/projects-sessions/hub-home/PrivateBrowserViewer.svelte';
import {
	askWords,
	clock,
	statusLabel
} from '../../src/components/projects-sessions/hub-home/PrivateBrowserViewer';
import type { PrivateBrowserViewerView } from '../../src/components/projects-sessions/hub-home/PrivateBrowserViewer.types';
import type { RemoteBrowserStatus } from '../../../remote/src/index';

const none = () => undefined;
const status: RemoteBrowserStatus = { state: 'watching', address: 'site.example/' };
const words = (html: string) => html.replace(/<!--.*?-->|<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function panel(extra: Partial<RemoteBrowserStatus>, reloadable = false, agentName?: string) {
	const next = { ...status, ...extra };
	const view = { state: next.state, status: next };
	const acts = { onTake: none, onHandBack: none, onReload: none, onEnd: none };
	const props = { view, computerName: 'Studio', agentName, left: 61_000, reloadable, ...acts };
	return words(render(PrivateBrowserPanel, { props }).body);
}
function cover(view: PrivateBrowserViewerView) {
	const props = { view, computerName: 'Studio', onRetry: none, onClose: none };
	return words(render(PrivateBrowserCover, { props }).body);
}
const ended = (extra: Partial<RemoteBrowserStatus>) =>
	cover({ state: 'ended', status: { state: 'ended', address: '', ...extra } });

test('the server shows Connecting and opens no connection', () => {
	const connect = vi.fn();
	const props = { hostId: 'h', sessionId: 's', title: 'Billing', computerName: 'Studio', connect };
	const body = words(render(PrivateBrowserViewer, { props }).body);
	expect(body).toContain('Opening a private connection to Studio.');
	expect(body).toContain('No page shown');
	expect(body).not.toContain('Take control');
	expect(connect).not.toHaveBeenCalled();
});

test('the panel offers what fits the state, and loading another way only to the person in control', () => {
	expect(panel({})).toContain('Your taps do nothing until you take control.');
	expect(panel({ need: true })).toContain('The agent needs you');
	expect(panel({ state: 'controlling' }, true)).toMatch(
		/Time left 1:01.*Hand back.*Page not working\?/
	);
	expect(panel({ state: 'held', held: 'connection' })).toContain('Take control again');
	expect(panel({ state: 'held', held: 'start' })).toMatch(
		/normal the first time.*Take control(?! again)/
	);
	expect(panel({})).not.toContain('Agent ');
	expect(panel({}, false, 'Architect')).toContain('Agent Architect');
});

test('a state without a page says plainly what happens', () => {
	expect(cover({ state: 'approval', code: '482913' })).toContain('482 913');
	expect(cover({ state: 'approval' })).toContain('needs your approval each time');
	const more = { ...status, state: 'approval' as const, continues: true };
	expect(cover({ state: 'approval', status: more }).trim()).toBe(
		'Approve on your iPhone to continue'
	);
	expect(cover({ state: 'offline', lost: true })).toMatch(/the agent is stopped.*Try again/);
	expect(ended({ saved: true })).toMatch(/Saved and locked.*sign in again.*Back to browsers/);
	expect(ended({ saved: false })).toContain('could not be saved');
	expect(ended({ unopened: 'refused' })).toContain('You said no on your iPhone.');
	expect(ended({ unopened: 'other' })).not.toContain('You said no');
});

test('no words anywhere say which browser runs', () => {
	const states = ['watching', 'taking-control', 'controlling', 'held'] as const;
	const said = states.map((state) => panel({ state }, true)).join() + JSON.stringify(askWords);
	expect(said).not.toMatch(/chrome|chromium|headless|light browser/i);
	expect(statusLabel({ state: 'watching', status: { ...status, need: true } }).label).toBe(
		'Needs you'
	);
	expect(clock(0)).toBe('0:00');
});

test('only the person in control gets a page that takes the keyboard', () => {
	const frame = { page: 'one', sequence: 1, width: 1280, height: 800, data: 'AAAA' };
	const page = (props: object) =>
		render(PrivateBrowserScreen, {
			props: { title: 'Billing', active: false, onInput: none, ...props }
		}).body;
	expect(page({ frame })).toContain('role="img"');
	expect(page({ frame })).not.toContain('tabindex');
	expect(page({ frame, active: true })).toContain('tabindex="0"');
	expect(page({ hidden: true })).toContain('The page is shown when you take control.');
});

test('more time is offered in the last minute, once, and hidden text stays hidden', () => {
	const bar = (left: number, extendable: boolean) => {
		const lease = { id: 'a', endsInMs: left, extendable };
		const props = { address: 'site.example/', lease, left, onPage: none, onExtend: none };
		return words(render(PrivateBrowserBar, { props }).body);
	};
	expect(bar(61_000, false)).not.toContain('Less than a minute');
	expect(bar(50_000, true)).toContain('Add 5 minutes');
	expect(bar(50_000, false)).toContain('Hand back soon');
	const field = { secret: true, top: 0.1, bottom: 0.2 };
	const props = { field, taps: 0, onInput: none };
	expect(render(PrivateBrowserTyping, { props }).body).toContain('type="password"');
});
