import { expect, test } from 'vitest';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { primaryJobsFixture } from '../../support/trackerPrimaryJobs';

test('MOCK the primary jobs owner monitors detached shared checks', async () => {
	const { data, stop, jobs } = await primaryJobsFixture();
	const { store } = data.runtime;
	const request = '63136beb-2df1-41c9-9285-28918ea7f511';
	store.appendLocal({
		itemId: 'detached01',
		fields: {
			title: 'Detached wait',
			kind: 'task',
			status: 'blocked',
			blocked_reason: `Waiting on shared check ${request} and 2dc1pv review`,
			'note+': `Shared check failed on dcnuc3 for ${'a'.repeat(40)} (request ${request}).`
		}
	});
	const running = jobs.run(stop.signal);
	try {
		await expect
			.poll(() => readWatchdogAlerts(store)['detached01:detached-check']?.reason, { timeout: 5000 })
			.toContain('is failed');
	} finally {
		stop.abort();
		await running;
		await data.close();
	}
}, 15000);
