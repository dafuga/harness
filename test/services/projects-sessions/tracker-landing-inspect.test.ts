import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { landingQueueFixture } from '../../support/trackerLandingAuthority';

test('inspect reports no pending merge when this computer holds none for the item', () => {
	const target = { repo: 'fixture/project', id: 'fixture123', pr: 123 };
	const { port } = landingQueueFixture(target.id, 'hub');
	expect(port({ ...target, ticket: randomUUID(), action: 'inspect' }, 'first')).toMatchObject({
		allowed: false,
		reason: 'No pending merge for this item on this computer'
	});
});
