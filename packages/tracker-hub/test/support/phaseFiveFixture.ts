import { env } from 'node:process';
import { info } from 'node:console';
import {
	chief,
	notificationFixture
} from '../../../../test/services/projects-sessions/tracker-notification/fixture';
import type { TrackerDeliveryRequest } from '../../../../src/services/projects-sessions/TrackerNotificationService.types';

/** A lost acknowledgement commits the effect before timing out. */
export function phaseFiveFixture({ mock }: { mock: true }) {
	if (mock !== true || env.NODE_ENV !== 'test' || env.VITEST !== 'true')
		throw new Error('Tracker MOCK requires Vitest in test mode');
	const logs: string[] = [];
	const effects: TrackerDeliveryRequest[] = [];
	const receipts = new Set<string>();
	let outcome: 'online' | 'outage' | 'lost-ack' = 'online';
	function log(message: string) {
		const line = '[MOCK] Tracker ' + message;
		logs.push(line);
		info(line);
	}
	log('offline notification fixture');
	const fixture = notificationFixture({
		options: { webhook: { destination: chief, batch: false }, log },
		async send(request) {
			const key = JSON.stringify([request.destination.kind, request.destination.id, request.id]);
			log(request.destination.kind + ' ' + outcome);
			if (outcome === 'outage') return { status: 'rejected', error: 'HTTP 503' };
			if (!receipts.has(key)) {
				receipts.add(key);
				effects.push(request);
			}
			if (outcome === 'lost-ack') throw new Error('MOCK acknowledgement timeout');
			return { status: 'sent' };
		}
	});
	return {
		...fixture,
		logs,
		effects,
		now: fixture.options.now,
		destinations: fixture.options.destinations,
		setOutcome(next: typeof outcome) {
			outcome = next;
		}
	};
}
