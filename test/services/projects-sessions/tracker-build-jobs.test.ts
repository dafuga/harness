import { expect, onTestFinished, test, vi } from 'vitest';
import { BoundedCommandAdapter } from '../../../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import type { TrackerBuildJobRunner } from '../../../src/services/projects-sessions/tracker-build-jobs/trackerBuildJobs.types';
import { fixtureSecret } from '../../support/trackerDispatchQueueFixture';
import {
	exchangeFleetReport,
	fleet,
	fleetReport,
	hubNode,
	minute,
	peerNode
} from '../../support/trackerFleetFixture';

const item = 'build00001';
const path = `/items/${item}`;
const page = 'ExamplePage';
const picture = 'https://example.test/mock-sheet.png';
const design = (revision: string) => ({
	pages: [{ name: page }],
	links: [
		{
			label: 'Canvas',
			url: `https://github.com/example/project/tree/${revision.repeat(40)}/designs/example`
		}
	]
});

async function buildFixture() {
	const processRunner = vi
		.spyOn(BoundedCommandAdapter.prototype, 'run')
		.mockRejectedValue(new Error('A MOCK job must never start a host process'));
	onTestFinished(() => {
		expect(processRunner).not.toHaveBeenCalled();
		processRunner.mockRestore();
	});
	const prepare = vi.fn<TrackerBuildJobRunner['prepare']>(async (job) => ({
		cwd: '/fixture/project',
		resume: job.attempt > 1
	}));
	const signedIn = vi.fn<TrackerBuildJobRunner['signedIn']>(async () => true);
	const available = vi.fn<NonNullable<TrackerBuildJobRunner['available']>>(async () => true);
	const run = vi.fn<TrackerBuildJobRunner['run']>(async () => ({ status: 'MOCK' }));
	const publish = vi.fn<TrackerBuildJobRunner['publish']>(async ({ kind }) =>
		kind === 'design-change'
			? design('b')
			: {
					summary: `MOCK ${kind} output`,
					pages: [{ name: page }],
					links: [{ kind: 'image', label: 'MOCK picture sheet', url: picture }]
				}
	);
	const nodes = fleet({ buildJobRunner: { prepare, signedIn, available, run, publish } });
	onTestFinished(nodes.close);
	await nodes.tick();
	await exchangeFleetReport(nodes, fleetReport(nodes, peerNode, ['project']));
	nodes.hub.store.appendLocal({
		itemId: item,
		fields: {
			title: 'Mock page',
			status: 'open',
			kind: 'task',
			project: 'project',
			task_type: 'build'
		}
	});
	const api = async (suffix = '', body?: object) => {
		const response = await nodes.hub.items.handle(
			new Request('http://tracker-fixture.invalid' + path + suffix, {
				method: body ? 'POST' : 'GET',
				body: body && JSON.stringify(body)
			})
		);
		return { status: response.status, data: await response.json() };
	};
	const first = (await api('/artifact', { stage: 'detail', artifact: design('a') })).data;
	const vote = (question: string, answer: object) =>
		api('/answer', { by: 'Daniel via Hub', review_question: question, ...answer });
	const claim = (node = peerNode) => requestJob(nodes, node, { action: 'claim' });
	const tick = async (node = nodes.peer) => node.buildJobs!.tick(new AbortController().signal);
	return { ...nodes, api, first, vote, claim, tick, prepare, signedIn, available, run, publish };
}

async function requestJob(nodes: ReturnType<typeof fleet>, node: string, input: object) {
	const response = await requestWire(nodes, node, '/sync/build-jobs', input);
	expect(response.status).toBe(200);
	return response.json();
}

function requestWire(nodes: ReturnType<typeof fleet>, node: string, target: string, input: object) {
	const request = { method: 'POST', pathAndQuery: target, body: JSON.stringify(input) };
	return nodes.hub.sync!.handle({
		...request,
		body: new Response(request.body).body,
		headers: new Headers({
			'x-tracker-node': node,
			authorization: new TrackerSyncAuthService(fixtureSecret).authorizationHeader(request)
		})
	});
}

test('MOCK approval runs plan then build, publishes both and creates no session', async () => {
	const f = await buildFixture();
	expect(f.first.question).toMatch(/^Review the design/);
	expect((await f.vote('Review the design (000000000000)?', { option: 1 })).status).toBe(409);
	expect((await f.vote(f.first.question, { option: 2 })).status).toBe(409);
	expect(await f.claim()).toEqual({ job: null });
	expect(f.run).not.toHaveBeenCalled();
	expect((await f.vote(f.first.question, { option: 1 })).status).toBe(200);
	const sessions = new TrackerDispatchRepository(f.hub.store);
	expect(sessions.candidates().map(({ id }) => id)).not.toContain(item);
	await f.tick();
	const plan = (await f.api()).data;
	expect(plan.question).toMatch(/^Review the plan/);
	expect(plan.needs_daniel).toBe(true);
	expect(f.run.mock.calls[0][0]).toEqual(['plan', 'page', page, '--json']);
	expect(await f.claim()).toEqual({ job: null });
	expect((await f.vote(plan.question, { option: 1 })).status).toBe(200);
	expect(sessions.candidates().map(({ id }) => id)).not.toContain(item);
	await f.tick();
	expect(f.run.mock.calls[1][0]).toEqual(['build', 'page', page, '--from', item, '--json']);
	expect(f.publish).toHaveBeenCalledTimes(2);
	expect((await f.api()).data.planning.artifacts.build.links).toContainEqual({
		kind: 'image',
		label: 'MOCK picture sheet',
		url: picture
	});
	expect(f.hub.store.database.prepare('SELECT id FROM runs').all()).toEqual([]);
	expect(sessions.candidates().map(({ id }) => id)).toContain(item);
});

test('MOCK changes use the owner’s exact words and a plan refusal returns to design', async () => {
	const f = await buildFixture();
	const words = 'Change the empty state.\nKeep the title.';
	await f.vote(f.first.question, { answer: `Request changes\n${words}` });
	await f.tick();
	expect(f.run.mock.calls[0][0]).toEqual(['design', 'page', page, '--change', words, '--json']);
	const changed = (await f.api()).data;
	expect(changed.question).not.toBe(f.first.question);
	await f.vote(changed.question, { option: 1 });
	await f.tick();
	const plan = (await f.api()).data;
	await f.vote(plan.question, { answer: 'Request changes\nRevisit the design.' });
	await f.tick();
	const returned = (await f.api()).data;
	expect(returned).toMatchObject({ needs_daniel: true, resolved: false });
	expect(returned.question).toMatch(/^Review the design/);
	expect(returned.question).not.toBe(changed.question);
	expect(f.run).toHaveBeenCalledTimes(2);
});

test('MOCK a dead host loses its build lease and the next host continues', async () => {
	const f = await buildFixture();
	await f.vote(f.first.question, { option: 1 });
	await f.tick();
	await f.vote((await f.api()).data.question, { option: 1 });
	const dead = await f.claim();
	expect(dead.job).toMatchObject({ kind: 'build', attempt: 1 });
	expect(await f.claim()).toEqual({ job: null });
	f.clock.at += 3 * minute;
	await f.hub.telemetry!(new AbortController().signal);
	const backup = fleetReport(f, hubNode, ['project']);
	await requestWire(f, hubNode, '/sync/machine', { sample: backup });
	expect(await requestJob(f, peerNode, { action: 'renew', token: dead.job.token })).toEqual({
		accepted: false
	});
	expect(
		await requestJob(f, peerNode, {
			action: 'finish',
			token: dead.job.token,
			outcome: { error: 'the command failed' }
		})
	).toEqual({ accepted: false });
	await f.tick(f.hub);
	expect(f.run.mock.calls[1][0]).toEqual(['build', 'continue', item]);
	expect(await f.claim()).toEqual({ job: null });
});

test('MOCK closes a checkout acquired as the worker shuts down', async () => {
	const f = await buildFixture();
	const stop = new AbortController();
	const close = vi.fn(async () => {});
	f.prepare.mockImplementationOnce(async () => {
		stop.abort();
		return { cwd: '/fixture/project', close };
	});
	await f.vote(f.first.question, { option: 1 });
	await expect(f.peer.buildJobs!.tick(stop.signal)).rejects.toThrow();
	expect(close).toHaveBeenCalledOnce();
	expect(f.run).not.toHaveBeenCalled();
});

test.each([
	['signedIn', 'provider sign-in is required'],
	['available', 'step not available on this CLI']
] as const)(
	'MOCK failed %s preflight reopens the card without running a command',
	async (check, explanation) => {
		const f = await buildFixture();
		f[check].mockResolvedValue(false);
		await f.vote(f.first.question, { option: 1 });
		await f.tick();
		expect(f.run).not.toHaveBeenCalled();
		expect(f.publish).not.toHaveBeenCalled();
		const failed = (await f.api()).data;
		expect(failed.needs_daniel).toBe(true);
		expect(failed.notes_log.at(-1).text).toContain(explanation);
		expect(failed.attachments).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ kind: 'design' }),
				expect.objectContaining({ kind: 'doc', title: 'Tracker job status' })
			])
		);
		const status = failed.attachments.find(
			({ title }: { title: string }) => title === 'Tracker job status'
		);
		expect((await f.api('/attachments/' + status.id)).data.markdown).toContain(explanation);
	}
);
