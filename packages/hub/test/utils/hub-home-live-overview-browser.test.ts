import { render } from 'svelte/server';
import HubHomeLive from '../../../reports/src/components/projects-sessions/hub-home/HubHomeLive.svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLive.types';
import type { OwnerHomeSnapshot } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import { liveNotice } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeLive';
import { mergeHomeSnapshots } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeMerge';
import { parseHomePayload } from '../../src/routes/api/hub-home/homePayload';
import {
	LinkedHomeService,
	type LinkedHome
} from '../../src/services/networking-security/LinkedHomeService';
import {
	recordedTracker,
	recordedTrackerFetch,
	expectedComputerOrder,
	seedComputerWork,
	seedLaunchPause,
	type RecordedTracker
} from '../support/recordedTracker';
import { recordedMacAnswer } from '../support/recordedTrackerMac';
import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';

let tracker: RecordedTracker;
const now = () => Date.parse(tracker.recordedAt);
const liveRuns = () => tracker.runs.filter((run) => run.ended_at === null);
const itemOf = (id: string) => tracker.items.find((item) => item.id === id)!;

beforeEach(() => {
	tracker = recordedTracker();
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(now());
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

function expectInitialProjectList(overview: HomeLiveOverview) {
	const html = render(HubHomeLive, { props: { local: overview, now: now() } }).body;
	expect(html).toContain(`See all projects (${overview.projects.length})`);
	for (const project of overview.projects) {
		if (project.running) expect(html).toContain(`>${project.agent}<`);
		else expect(html).not.toContain(`>${project.agent}<`);
	}
	const stopped = { ...overview, projects: overview.projects.map((p) => ({ ...p, running: 0 })) };
	const quiet = render(HubHomeLive, { props: { local: stopped, now: now() } }).body;
	expect(quiet).toContain('No projects have a running session.');
	expect(quiet).not.toContain('class="hh-live-head"');
}

const api = {
	get: async () => ({ computers: [{ hostId: 'a'.repeat(40), name: 'Mac', online: true }] })
};
const linkedService = (answer: unknown, chat = vi.fn()) =>
	new LinkedHomeService(
		api as never,
		'owner',
		() =>
			({
				home: async () => answer,
				chat,
				close: () => {}
			}) as never
	);
const linked = (answer: unknown) => linkedService(answer).read();

async function expectAcknowledgement(answer: unknown, itemId: string, infoId: string) {
	const trackerFetch = recordedTrackerFetch(tracker);
	const write = vi.fn(async (_url: string | Request | URL, _init?: RequestInit) =>
		Response.json({})
	);
	const mac = createHomeChatWriter(((url, init) =>
		init?.method === 'POST' ? write(url, init) : trackerFetch(url, init)) as typeof fetch);
	const service = linkedService(answer, vi.fn(mac));
	await service.read();
	const command = {
		id: '13f88678-9aab-4f77-9bdd-ffd9059cab78',
		kind: 'info-read' as const,
		agentId: 'cos',
		itemId,
		question: null,
		text: 'Mark as read',
		infoIds: [infoId]
	};
	expect(await service.chat(command)).toEqual({ id: command.id, status: 'sent' });
	expect(write).toHaveBeenCalledOnce();
	const [url, init] = write.mock.calls[0];
	expect(url).toBe(`http://127.0.0.1:7701/items/${itemId}/read`);
	expect(new Headers(init?.headers).get('x-tracker-as')).toBe('Daniel');
	expect(JSON.parse(String(init?.body))).toEqual({ ids: [infoId] });
}

function expectComputerDetails(
	machine: HomeLiveOverview['machines'][number] | undefined,
	remoteTitle: string
) {
	expect(machine).toMatchObject({
		agentCount: 2,
		modelProcessCount: 2,
		testRunnerCount: 3,
		reasons: ['5-min load 18 > 15 (1.5x 10 cores)', 'memory pressure is critical'],
		resources: {
			ramAvailableMB: 12288,
			ramTotalMB: 65536,
			memoryPressure: 'critical',
			cores: 10,
			loadOne: 3.5,
			diskFreeGB: 45.5
		},
		sessions: ['Use [redacted]', remoteTitle].map((title) => ({
			title,
			origin: 'studio-mac'
		}))
	});
}

function expectPausedLaunch(overview: HomeLiveOverview) {
	const paused = overview.projects
		.flatMap(({ rows }) => rows)
		.find(({ itemId }) => itemId === 'paused-fixture');
	expect(paused).toMatchObject({
		status: 'open',
		state: 'blocked',
		now: 'Automatic launch paused by operator'
	});
}

describe('how the browser receives it', () => {
	test('the overview arrives from the linked computer, with credentials redacted', async () => {
		const remoteTitles = seedComputerWork(tracker);
		seedLaunchPause(tracker);
		const secret = 'ghp_' + 'a'.repeat(36);
		itemOf(liveRuns()[0].item_id).title = `Use ${secret}`;
		const described = itemOf(liveRuns()[0].item_id);
		const update = {
			id: '001795953600000-000001-fixture',
			text: `Deployment checked. ${secret}`,
			by: 'Fixture',
			at: '2026-11-29T12:00:00.000Z'
		};
		Object.assign(described, { unread_info: [update] });
		const utilization = { actual: { cpu: 42, ram: 61 }, target: { cpu: 80, ram: 75 } };
		Object.assign(tracker.machines.find(({ node }) => node === 'harbor-mbp-2')!, { utilization });
		const answer = await recordedMacAnswer(tracker);
		answer.liveOverview.projects[0].rows[0].title = `Again ${secret}`;
		const { snapshot } = await linked(answer);

		expect(snapshot?.liveOverview?.projects).toHaveLength(answer.liveOverview.projects.length);
		expect(
			snapshot?.liveOverview?.machines.find(({ name }) => name === 'harbor-mbp-2')?.utilization
		).toEqual(utilization);
		expect(snapshot?.liveOverview?.forYou).toMatchObject([
			{ itemId: described.id, messages: [{ ...update, text: 'Deployment checked. [redacted]' }] }
		]);
		expect(JSON.stringify(snapshot)).not.toContain(secret);
		expect(snapshot!.liveOverview!.machines.map(({ name }) => name)).toEqual(expectedComputerOrder);
		const overview = snapshot!.overview;
		expect(overview.status === 'ready' && overview.machines.map(({ name }) => name)).toEqual(
			expectedComputerOrder
		);
		const machine = snapshot!.liveOverview!.machines.find(({ name }) => name === 'harbor-mbp-2');
		expectComputerDetails(machine, remoteTitles[1]);
		expectInitialProjectList(snapshot!.liveOverview!);
		expect(snapshot?.liveOverview?.runningAgentCount).toBe(14);
		expectPausedLaunch(snapshot!.liveOverview!);
		await expectAcknowledgement(answer, described.id, update.id);
	});

	test('an overview this Hub cannot read leaves the rest of Home in place', async () => {
		const answer = await recordedMacAnswer(tracker);
		answer.liveOverview = { projects: 'unreadable' };
		const { snapshot, answered } = await linked(answer);

		expect(answered).toBe(1);
		expect(snapshot?.liveOverview).toBeUndefined();
		expect(snapshot?.agents.length).toBeGreaterThan(0);
	});

	test('two computers give one overview: the one holding the newest Tracker change', async () => {
		const fresh = (await linked(await recordedMacAnswer(tracker))).snapshot!;
		const behind = structuredClone(fresh);
		for (const project of behind.liveOverview!.projects)
			project.updatedAt = '2026-11-20T00:00:00.000Z';
		behind.liveOverview!.readAt = new Date(now() + 5000).toISOString();

		expect(mergeHomeSnapshots([behind, fresh])?.liveOverview).toEqual(fresh.liveOverview);
		expect(mergeHomeSnapshots([fresh, behind])?.liveOverview).toEqual(fresh.liveOverview);
	});
});

test('neither the uploaded snapshot nor what the Hub accepts for storage can carry it', async () => {
	const answer = await recordedMacAnswer(tracker);
	const uploaded = buildHomeSnapshot(
		await readTrackerSources(recordedTrackerFetch(tracker), true),
		noProviders,
		now()
	);

	expect(answer.liveOverview.projects.length).toBeGreaterThan(0);
	expect(uploaded).not.toHaveProperty('liveOverview');
	expect(parseHomePayload(answer)).not.toHaveProperty('liveOverview');
});

describe('what the page says when there is nothing to show', () => {
	const reading = (extra: Partial<LinkedHome>): LinkedHome => ({
		linked: 1,
		answered: 1,
		snapshot: null,
		...extra
	});

	test('a failed computer list is not reported as having no linked computer', async () => {
		const service = new LinkedHomeService(
			{
				get: async () => {
					throw new Error('offline');
				}
			} as never,
			'owner'
		);
		const result = await service.read();

		expect(result.unlisted).toBe(true);
		expect(liveNotice(result)).toContain('could not be listed');
	});

	test('loading, unlinked, unanswered and out-of-date computers each say what is true', () => {
		const old = { overview: { status: 'ready' } } as OwnerHomeSnapshot;
		const blind = { overview: { status: 'unavailable' } } as OwnerHomeSnapshot;

		expect(liveNotice(null)).toContain('Reading');
		expect(liveNotice(reading({ linked: 0, answered: 0 }))).toContain('No computer is linked');
		expect(liveNotice(reading({ answered: 0 }))).toContain('nothing here is current');
		expect(liveNotice(reading({ snapshot: old }))).toContain('Update Harness on your Mac');
		expect(liveNotice(reading({ snapshot: blind }))).toContain('could not read Tracker');
	});
});
