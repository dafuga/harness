import { expect, test } from 'vitest';
import { sendWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import type { TrackerWatchdogAlert } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog.types';
import { alert, cosDeliveryFixture, minute, noon } from '../../support/trackerCosDeliveryFixture';

function queued(kind: string, name: string, at: number): TrackerWatchdogAlert {
	const reason = `Synthetic ${name} message.`;
	return { ...alert(kind, at), id: name, item_id: name, reason, identity: reason };
}

/** The first message Chief of Staff gets from this queue. */
async function firstBatch(alerts: readonly TrackerWatchdogAlert[]) {
	const sent: string[] = [];
	await cosDeliveryFixture(({ store }) =>
		sendWatchdogAlerts(
			store,
			{
				batchLimit: 4,
				scan: async () => null,
				nudge: async () => false,
				async send(batch) {
					sent.push(...batch.map(({ id }) => id));
					return true;
				}
			},
			alerts,
			new AbortController().signal
		)
	);
	return sent;
}

const older = (kind: string) =>
	[0, 1, 2, 3, 4].map((index) => queued(kind, `${kind}-${index}`, noon - (20 - index) * minute));

for (const kind of ['alert', 'cos-message', 'flag-refused'])
	test(`a held ask does not wait behind older ${kind} messages`, async () => {
		const batch = await firstBatch([...older(kind), queued('chief-review', 'held-ask', noon)]);
		expect(batch[0]).toBe('held-ask');
		expect(batch).toHaveLength(4);
	});

test('outages still go first, and Tracker plumbing does not jump session messages', async () => {
	const batch = await firstBatch([
		queued('chief-only-review', 'plumbing', noon - 30 * minute),
		...older('alert').slice(0, 1),
		queued('chief-review', 'held-ask', noon - minute),
		queued('chief-review-emergency', 'emergency', noon)
	]);
	expect(batch).toEqual(['emergency', 'held-ask', 'alert-0', 'plumbing']);
});
