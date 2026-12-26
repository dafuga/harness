import { afterEach, test } from 'vitest';
import { expect } from '../../verificationExpect';
import {
	handFixture,
	seedFinishedRun,
	start
} from '../../support/trackerHandSessionLivenessFixture';

const open: ReturnType<typeof handFixture>[] = [];
const fixtureFor = (...input: Parameters<typeof handFixture>) => {
	const fixture = handFixture(...input);
	open.push(fixture);
	return fixture;
};
afterEach(() => open.splice(0).forEach(({ database }) => database.close()));

const ember = { cli: 'muse', model: 'muse-ember-1.1', rung: 'ember', effort: 'max' };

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
