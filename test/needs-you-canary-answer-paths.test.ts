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

	// The Hub web path is the shared Home writer, which the app surfaces also use.
	const shared = ([surface, app]: readonly [CanarySurface, CanarySurface]) =>
		app === 'web' && surface !== 'web';

	test.each(crossed.filter((pair) => !shared(pair)))(
		'fails a %s ask answered through the %s app',
		async (surface, app) => {
			const { outcome } = await judged(surface, app);
			expect(outcome).toMatchObject({ state: 'failed' });
		}
	);
});

describe('needs-you canary and the shared Home writer', () => {
	test.each(['mac', 'iphone'] as const)(
		'cannot confirm the device of a %s ask answered on an app Home screen',
		async (surface) => {
			const { item, outcome } = await judged(surface, surface, tapAppHome);
			expect(item.answered_by).toBe('Daniel via Hub');
			expect(outcome.state).toBe('unconfirmed');
			expect(outcome.detail).toContain('cannot name the device');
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
		await tapAppHome(tracker, id, ask, 3);
		const item = await tracker.read(`/items/${id}`);
		expect(judgeAnswer(item, ask).state).toBe('failed');
	});
});
