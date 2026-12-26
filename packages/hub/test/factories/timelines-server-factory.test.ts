import { expect, test, vi } from 'vitest';
import { timelines } from '../../src/lib/factories/TimelinesServerFactory';
import type { HubApiRuntime } from '../../src/utils/networking-security/hubRuntime';
import { actor, commit, outsider, project, projectionFixture } from '../support/projectionFixture';

const version = 'a'.repeat(64);

test('a timeline is not read for an actor without an id or without the project', async () => {
	const f = projectionFixture();
	const load = vi.fn();
	f.projection.load = load;
	const as = (who: typeof actor) =>
		timelines(
			{ auth: { actor: async () => who }, connect: () => f } as unknown as HubApiRuntime,
			new Request(
				`https://example.test/api/timelines/${version}?projectId=${project.id}&commit=${commit}`
			),
			version
		);
	expect((await as({ ...actor, id: ' ' })).status).toBe(401);
	expect([(await as(outsider)).status, (await as(outsider)).status]).toEqual([403, 403]);
	expect(load).not.toHaveBeenCalled();
});
