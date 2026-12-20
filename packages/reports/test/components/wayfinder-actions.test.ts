import { afterEach, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import Detail from '../../src/components/projects-sessions/hub-home/HubHomePlanDetail.svelte';
import {
	readMap,
	confirmDecision,
	type PublishedMap
} from '../../src/lib/projects-sessions/hub-home/wayfinderClient';
const base = 'https://github.com/example/hub/issues/';
const ticket = {
	id: 3,
	title: 'Which route?',
	state: 'open' as const,
	assignees: ['owner'],
	url: base + '3',
	body: 'Choose one'
};
const map: PublishedMap = {
	task: 'p',
	project: 'Hub',
	id: 2,
	title: 'Route',
	url: base + '2',
	destination: 'Ship',
	decisions: '',
	openQuestions: '',
	tickets: [ticket],
	revision: 'a'.repeat(64),
	approved: false,
	canWrite: true,
	stale: false,
	fetchedAt: '2026-12-19T09:00:00Z'
};
const answer = { id: 3, answer: ' Route A ' };
const receipt = { url: ticket.url + '#issuecomment-9', issue: 3, closed: true };
function mock(data: unknown, status = 200) {
	const request = vi.fn().mockResolvedValue(Response.json(data, { status }));
	vi.stubGlobal('fetch', request);
	return request;
}
afterEach(() => vi.unstubAllGlobals());
test('web detail starts loading without claiming approval or showing an answer form', () => {
	const plan = {
		id: 'p',
		project: 'Hub',
		title: 'Plan',
		steps: [],
		total: 0,
		done: 0,
		updatedAt: 'today',
		state: 'draft' as const
	};
	const props = { plan, close() {} };
	const html = render(Detail, { props }).body;
	expect(html).toContain('Loading map');
	expect(html).not.toContain('Map approved');
	expect(html).not.toContain('Send answer');
	expect(render(Detail, { props: { ...props, mac: true } }).body).not.toContain('Loading map');
});
test('reads the published plan without caching and preserves stale snapshots', async () => {
	const signal = new AbortController().signal;
	const stale = { ...map, stale: true };
	const request = mock(stale);
	expect(await readMap('p', 'Hub', signal)).toEqual(stale);
	expect(request).toHaveBeenCalledWith(
		'/api/maps/p',
		expect.objectContaining({ signal, cache: 'no-store', redirect: 'error' })
	);
});
test.each([
	{ task: 'other' },
	{ project: 'other' },
	{ url: 'javascript:bad' },
	{ tickets: [ticket, ticket] },
	{ tickets: [{ ...ticket, url: base + '4' }] }
])('rejects unrelated map data %j', async (patch) => {
	mock({ ...map, ...patch });
	await expect(readMap('p', 'Hub', new AbortController().signal)).rejects.toThrow();
});
test('never writes when stale, unauthorized, approved, closed, missing or blank', async () => {
	const request = mock({});
	for (const patch of [{ stale: true }, { canWrite: false }, { approved: true }])
		await expect(confirmDecision({ ...map, ...patch }, 'approve')).rejects.toThrow();
	for (const source of [
		{ ...map, stale: true },
		{ ...map, canWrite: false },
		{ ...map, tickets: [] },
		{ ...map, tickets: [{ ...ticket, state: 'closed' as const }] }
	])
		await expect(confirmDecision(source, answer)).rejects.toThrow();
	await expect(confirmDecision(map, { id: 3, answer: ' ' })).rejects.toThrow();
	expect(request).not.toHaveBeenCalled();
});
test('approval confirms exactly the displayed revision', async () => {
	const proof = { url: map.url + '#issuecomment-10', issue: 2, closed: false };
	const request = mock({ receipt: proof });
	expect(await confirmDecision(map, 'approve')).toEqual({ receipt: proof });
	expect(request.mock.calls[0][0]).toBe('/api/maps/p/approve');
	expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
		confirmed: true,
		revision: map.revision
	});
});
test('answer explicitly confirms closure and requires its comment', async () => {
	const request = mock({ receipt });
	expect(await confirmDecision(map, answer)).toEqual({ receipt });
	expect(request.mock.calls[0][0]).toBe('/api/maps/p/tickets/3/answer');
	expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
		confirmed: true,
		close: true,
		revision: map.revision,
		answer: 'Route A'
	});
});
test.each([
	{ closed: false },
	{ issue: 4 },
	{ url: map.url + '#issuecomment-9' },
	{ url: ticket.url },
	{ url: 'javascript:bad' }
])('rejects unverified receipts %j', async (patch) => {
	mock({ receipt: { ...receipt, ...patch } });
	await expect(confirmDecision(map, answer)).rejects.toThrow();
});
test.each([403, 409])('does not accept a receipt on HTTP %i', async (status) => {
	mock({ receipt }, status);
	expect(await confirmDecision(map, answer)).toEqual({ error: expect.any(String) });
});
