import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { judgeAnswer } from '../scripts/needs-you-canary/awaitAnswer';
import type { CanarySurface } from '../scripts/needs-you-canary/canary.types';
import { canaryAsk } from '../scripts/needs-you-canary/canaryAsk';
import { canarySurfaces } from '../scripts/needs-you-canary/runCanary';
import {
	raise,
	realTracker,
	tapAppHome,
	tapThrough,
	type RealTracker
} from './support/needsYouCanaryClients';

let tracker: RealTracker;
beforeEach(() => void (tracker = realTracker()));
afterEach(() => tracker.close());

/** What the canary decides after `app` answers the ask it raised for `surface`. */
async function judged(surface: CanarySurface, app: CanarySurface, tap = tapThrough[app]) {
	const ask = canaryAsk({
		surface,
		release: 'release-item',
		nonce: 'n1x',
		expected: 2,
		byHand: true
	});
	const id = await raise(tracker, ask);
	await tap(tracker, id, ask, ask.expected);
	const item = await tracker.read(`/items/${id}`);
	expect(item).toMatchObject({ answer: 'Canary B', answer_option: 2 });
	return { item, outcome: judgeAnswer(item, ask) };
}

describe('needs-you canary reads what each app really writes', () => {
	test.each(canarySurfaces)('passes a %s ask answered through that app', async (surface) => {
		const { outcome } = await judged(surface, surface);
		expect(outcome).toMatchObject({ state: 'passed' });
	});

	const crossed = canarySurfaces.flatMap((surface) =>
		canarySurfaces.filter((app) => app !== surface).map((app) => [surface, app] as const)
	);

	test.each(crossed)('fails a %s ask answered through the %s app', async (surface, app) => {
		const { outcome } = await judged(surface, app);
		expect(outcome.state).toBe('failed');
	});
});

describe('needs-you canary and the shared Home writer', () => {
	test.each(canarySurfaces)(
		'passes a %s Home tap only when the stored source matches',
		async (surface) => {
			const home =
				(origin: CanarySurface): typeof tapThrough.web =>
				(tracker, id, ask, option) =>
					tapAppHome(tracker, id, ask, { option, origin });
			const { item, outcome } = await judged(surface, surface, home(surface));
			expect(item).toMatchObject({
				answered_by: 'Daniel via Hub',
				answer_origin: surface
			});
			expect(outcome.state).toBe('passed');
			for (const other of canarySurfaces.filter((origin) => origin !== surface)) {
				const result = await judged(surface, other, home(other));
				expect(result.outcome.state).toBe('failed');
			}
		}
	);

	test.each(['mac', 'iphone'] as const)('fails a wrong %s option there', async (surface) => {
		const ask = canaryAsk({
			surface,
			release: 'release-item',
			nonce: 'n1x',
			expected: 2,
			byHand: true
		});
		const id = await raise(tracker, ask);
		await tapAppHome(tracker, id, ask, { option: 3, origin: surface });
		const item = await tracker.read(`/items/${id}`);
		expect(judgeAnswer(item, ask).state).toBe('failed');
	});
});
