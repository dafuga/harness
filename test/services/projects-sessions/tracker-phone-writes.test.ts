import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { measureWorkload } from '../../support/measureWorkload';
import { hub, phoneWrite } from './trackerPhoneFixture';

const intentId = (position: number) => '00000000-0000-4000-8000-00000000000' + position;

test('commits scoped phone notes and answers with durable receipts and flag comparisons', () =>
	measureWorkload('service.projects-sessions-tracker-phone-replica', 'queued-writes', async () => {
		const fixture = hub();
		onTestFinished(() => fixture.db.close());
		fixture.item('fixture001', { title: 'Review task', status: 'open' });
		const note = { intentId: intentId(1), action: 'note', text: 'From the phone' };
		expect((await fixture.write(note, '')).status).toBe(403);
		expect((await fixture.write(note, phoneWrite.token, 'other-phone')).status).toBe(403);
		const saved = { intentId: note.intentId, status: 'accepted' };
		expect(await (await fixture.write(note)).json()).toEqual(saved);
		fixture.restart();
		expect(await (await fixture.write(note)).json()).toEqual(saved);
		const before = await (await fixture.pull()).json();
		expect(before.rows[0].notes).toMatchObject([{ text: note.text }]);
		const flag = {
			intentId: intentId(2),
			action: 'flag',
			text: 'First question',
			revision: before.rows[0].attentionRevision
		};
		expect(await (await fixture.write(flag)).json()).toMatchObject({ status: 'accepted' });
		const flagged = await (await fixture.pull('&cursor=' + before.cursor)).json();
		const answer = {
			intentId: intentId(3),
			action: 'answer',
			text: 'An answer',
			revision: flagged.operations[0].row.attentionRevision
		};
		fixture.item(
			'fixture001',
			{ needs_daniel: 1, resolved: 0, question: 'New question' },
			'Chief of Staff'
		);
		expect(await (await fixture.write(answer)).json()).toMatchObject({
			status: 'conflict',
			reason: 'attention'
		});
		const current = await (await fixture.pull()).json();
		expect(current.rows[0].flag).toMatchObject({ state: 'open', question: 'New question' });
		expect(
			await (
				await fixture.write({
					...answer,
					intentId: intentId(4),
					revision: current.rows[0].attentionRevision
				})
			).json()
		).toMatchObject({ status: 'accepted' });
		const resolved = await (await fixture.pull()).json();
		expect(resolved.rows[0].flag).toMatchObject({ state: 'resolved', question: 'New question' });
	}));
