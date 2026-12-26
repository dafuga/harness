import { expect } from 'vitest';
import { verifyBlockedLaunchCli } from './trackerObservedRunFixture';
import { fixtureTrackerJson, trackerProcess } from './trackerNodeProcess';
import type { TrackerNodeFixture } from './trackerNodeProcess.types';

export async function verifyLaunchCliOptions(spoke: TrackerNodeFixture, id: string) {
	const short = id.slice(0, 6);
	const { id: visualId } = await fixtureTrackerJson(spoke, ['add', 'Design a dashboard mockup']);
	expect(await fixtureTrackerJson(spoke, ['pick', visualId])).toMatchObject({
		task_type: 'design', // Design work starts on Fable whatever the provider window is.
		rung: 'fable',
		model: 'claude-fable-5-2',
		cli: 'claude',
		effort: 'high',
		pinned: false
	});
	await fixtureTrackerJson(spoke, ['update', visualId, '--kind', 'coordinator']);
	expect(await fixtureTrackerJson(spoke, ['pick', visualId])).toMatchObject({
		task_type: 'coordinator',
		model: 'claude-opus-5-5'
	});
	const launch = ['launch', short, '--project', 'Tracker', '--model', 'Fable:high'];
	const rejected = await trackerProcess(spoke, [...launch, '--context-limit', '200000']).exited;
	expect(rejected).toMatchObject({
		code: 1,
		stdout: '',
		stderr: expect.stringContaining('launcher disabled')
	});
	const launched = await fixtureTrackerJson(spoke, ['show', short]);
	expect(launched).toMatchObject({
		id,
		auto: expect.stringMatching(/^synthetic-spoke@/),
		launch_source: 'manual',
		launch_target: 'synthetic-spoke',
		project: 'Tracker',
		model: 'Fable:high',
		context_limit: 200_000
	});
	const pending = await trackerProcess(spoke, [...launch, '--force', '--json']).exited;
	expect(pending.code).toBe(1);
	expect(JSON.parse(pending.stdout)).toMatchObject({ launch_state: 'pending', launch_eta: null });
	expect(pending.stdout).toContain(`tracker unlaunch ${id}`);
	expect(await fixtureTrackerJson(spoke, ['show', short])).toEqual(launched);
	await verifyQueuedContextLimit(spoke, launch, short, launched.auto);
	expect(await fixtureTrackerJson(spoke, ['pick', short])).toMatchObject({
		rung: 'fable',
		model: 'claude-fable-5-2',
		effort: 'high',
		pinned: true
	});
	await verifyBlockedLaunchCli(spoke, short, launched.auto);
	expect((await trackerProcess(spoke, ['launch', short, '--model', 'sol:low']).exited).code).toBe(
		1
	);
	await verifyLaunchToggle(spoke, short, id);
}

async function verifyLaunchToggle(spoke: TrackerNodeFixture, short: string, id: string) {
	expect(await fixtureTrackerJson(spoke, ['launch', 'off', short])).toMatchObject({
		id,
		auto: null,
		schedule_off: true
	});
	expect(await fixtureTrackerJson(spoke, ['launch', 'on', short])).toMatchObject({
		id,
		schedule_off: false
	});
}

async function verifyQueuedContextLimit(
	spoke: TrackerNodeFixture,
	launch: string[],
	short: string,
	auto: string
) {
	const launchWithLimit = (limit: string) =>
		trackerProcess(spoke, [...launch, '--context-limit', limit]).exited;
	expect(await launchWithLimit('200001')).toMatchObject({
		code: 1,
		stderr: expect.stringContaining('from 1 to 200000')
	});
	expect(await launchWithLimit('150000')).toMatchObject({
		code: 1,
		stderr: expect.stringContaining('launcher disabled')
	});
	expect(await fixtureTrackerJson(spoke, ['show', short])).toMatchObject({
		auto,
		context_limit: 150_000
	});
	expect(await launchWithLimit('default')).toMatchObject({
		code: 1,
		stderr: expect.stringContaining('launcher disabled')
	});
	expect(await fixtureTrackerJson(spoke, ['show', short])).toMatchObject({
		auto,
		context_limit: null
	});
}

/** Run the 20-second remote confirmation timeout on its own item alongside independent checks. */
export async function withLaunchCliTimeout(
	hub: TrackerNodeFixture,
	spoke: TrackerNodeFixture,
	run: () => Promise<void>
) {
	const { id } = await fixtureTrackerJson(spoke, [
		'add',
		'Remote launch confirmation timeout',
		'--later'
	]);
	const short = id.slice(0, 6);
	const { child, exited } = trackerProcess(spoke, ['launch', short, '--computer', 'grok-box']);
	try {
		await run();
	} catch (error) {
		child.kill('SIGTERM');
		await exited;
		throw error;
	}
	expect(await exited).toMatchObject({
		code: 1,
		stdout: '',
		stderr: expect.stringContaining('no run confirmation within 20 seconds on grok-box')
	});
	expect(await fixtureTrackerJson(spoke, ['launch', 'off', short])).toMatchObject({
		id,
		auto: null
	});
	await expect
		.poll(() => fixtureTrackerJson(hub, ['show', id]), { timeout: 8_000 })
		.toMatchObject({ id, auto: null });
}
