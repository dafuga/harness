import { expect, test, vi } from 'vitest';
import { POST as approve } from '../../src/routes/api/maps/[task]/approve/+server';
import { POST as answer } from '../../src/routes/api/maps/[task]/tickets/[id]/answer/+server';

const resolve = vi.hoisted(() => vi.fn());
vi.mock('../../src/routes/api/tracker-overview/trackerOverviewPolicy', () => ({
	overviewSessions: () => ({ resolve })
}));
const hub = 'https://hub.example';
const other = 'https://foreign.example';
test.each([
	[hub, undefined],
	[hub, other],
	[other, other],
	[other, hub]
])(
	'rejects writes to %s with origin %s before resolving authority',
	async (destination, origin) => {
		const platform = { env: { HARNESS_PUBLIC_ORIGIN: hub } } as App.Platform;
		for (const [path, handler] of [
			['approve', approve],
			['tickets/2/answer', answer]
		] as const) {
			const request = new Request(destination + '/api/maps/task/' + path, {
				method: 'POST',
				headers: origin ? { origin } : {}
			});
			expect((await handler({ request, platform })).status).toBe(403);
		}
		expect(resolve).not.toHaveBeenCalled();
	}
);
