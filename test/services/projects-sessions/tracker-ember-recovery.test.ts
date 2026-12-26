import { afterEach, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { handLaunchSelection } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHandLaunchSelection';
import {
	handFixture,
	host,
	itemId,
	seedFinishedRun,
	start
} from '../../support/trackerHandSessionLivenessFixture';

const alertReasons = (fixture: ReturnType<typeof handFixture>) =>
	Object.values(
		JSON.parse(fixture.store.getMeta('watchdog_alerts') ?? '{}') as Record<
			string,
			{ reason: string }
		>
	)
		.map(({ reason }) => reason)
		.join(' ');

const open: ReturnType<typeof handFixture>[] = [];
const fixtureFor = (...input: Parameters<typeof handFixture>) => {
	const fixture = handFixture(...input);
	open.push(fixture);
	return fixture;
};
afterEach(() => open.splice(0).forEach(({ database }) => database.close()));

const ember = {
	cli: 'muse',
	model: 'muse-ember-1.1',
	rung: 'ember',
	effort: 'max',
	failureReason: 'session exited without tracker done (exit 0)'
};

test('a clean Ember exit relaunches once with its rung rerouted through current routing', async () => {
	const fixture = fixtureFor();
	seedFinishedRun(fixture, ember);
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).toHaveBeenCalledOnce();
	expect(fixture.launch.mock.calls[0]?.[1]?.rung).toMatchObject({
		id: ember.rung,
		cli: ember.cli,
		model: ember.model,
		effort: ember.effort,
		reroute: true
	});
	fixture.at(61);
	await fixture.tick();
	expect(fixture.launch).toHaveBeenCalledOnce();
});

test('a provider hold keeps a verified Ember exit from relaunching', async () => {
	const fixture = fixtureFor();
	seedFinishedRun(fixture, ember);
	fixture.store.writeMeta({ autolaunch_quota_muse: new Date(start).toISOString() });
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).not.toHaveBeenCalled();
});

test.each([
	['done item', { status: 'done' }],
	['blocked item', { status: 'blocked', blocked_reason: 'waiting on Chief of Staff' }],
	['item waiting on Daniel', { needs_daniel: 1, question: 'Approve release?' }],
	['parked item', { parked_until: new Date(start + 7_200_000).toISOString() }]
])('a %s with a finished Ember run never requests recovery', async (_label, fields) => {
	const fixture = fixtureFor(fields);
	seedFinishedRun(fixture, ember);
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).not.toHaveBeenCalled();
});

test('no approved route produces an actionable alert after a verified Ember exit', async () => {
	const fixture = fixtureFor();
	seedFinishedRun(fixture, ember);
	fixture.launch.mockResolvedValue({
		status: 'held',
		reason: 'no approved Tracker repository or platform for this node'
	} as never);
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).toHaveBeenCalledOnce();
	const stored = alertReasons(fixture);
	expect(stored).toContain('no approved Tracker repository or platform');
	expect(stored).toContain('Chief of Staff should inspect');
	expect(stored).toContain('unblock the item');
});

test('a verified Gemini exit is accepted for recovery instead of refused as unsupported', async () => {
	const fixture = fixtureFor();
	seedFinishedRun(fixture, {
		cli: 'gemini',
		model: 'gemini-4-neon',
		rung: 'gemini-4-neon',
		effort: 'medium'
	});
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).toHaveBeenCalledOnce();
	expect(fixture.launch.mock.calls[0]?.[1]?.rung).toMatchObject({
		cli: 'gemini',
		model: 'gemini-4-neon',
		reroute: true
	});
});

test.each([
	['gemini-4-neon:medium', { cli: 'gemini', model: 'gemini-4-neon', effort: 'medium' }],
	['muse-ember-1.1:max', { cli: 'muse', model: 'muse-ember-1.1', effort: 'max' }]
])('hand-launch model detection recognizes %s', (spec, expected) => {
	const fixture = fixtureFor();
	fixture.note(`hand-launched ${spec} on ${host}`);
	expect(handLaunchSelection(fixture.items.getStored(itemId), host)).toMatchObject(expected);
});

test.each(['gemini', 'muse'] as const)(
	'missing model evidence on supported provider %s reports no verified model',
	async (cli) => {
		const fixture = fixtureFor();
		seedFinishedRun(fixture, { cli, model: 'unknown', rung: cli, effort: 'medium' });
		fixture.at(60);
		await fixture.tick();
		expect(fixture.launch).not.toHaveBeenCalled();
		const stored = alertReasons(fixture);
		expect(stored).toContain('no verified model');
		expect(stored).toContain(`provider "${cli}"`);
		expect(stored).not.toContain('unsupported provider');
	}
);

test.each([
	[{ cli: 'bogus', model: 'bogus-1', rung: 'bogus', effort: 'high' }],
	[{ cli: 'muse', model: 'muse-ember-9.9', rung: 'ember', effort: 'max' }]
])(
	'an unsupported provider run %j launches nothing and names the owner and action',
	async (run) => {
		const fixture = fixtureFor();
		seedFinishedRun(fixture, run);
		fixture.at(60);
		await fixture.tick();
		expect(fixture.launch).not.toHaveBeenCalled();
		const alerts = JSON.parse(fixture.store.getMeta('watchdog_alerts') ?? '{}') as Record<
			string,
			{ reason: string }
		>;
		const stored = Object.values(alerts)
			.map(({ reason }) => reason)
			.join(' ');
		expect(stored).toContain('unsupported provider');
		expect(stored).toContain(`"${run.cli}"`);
		expect(stored).toContain(run.model);
		expect(stored).not.toContain('no verified model');
		expect(stored).toContain('Chief of Staff should inspect');
		expect(stored).toContain('unblock the item');
	}
);
