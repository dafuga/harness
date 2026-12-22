import type { StatementSync } from 'node:sqlite';
import { expect, vi } from 'vitest';
import type { TrackerSlotFixture } from './trackerSlotFixture.types';

/** A finished item's note history is never read again; a running one still is. */
export async function verifyWatchdogNoteReads({ runtime, database }: TrackerSlotFixture) {
	const note = 'Archived note about the finished run';
	runtime.store.appendLocal({ itemId: 'first00001', fields: { 'note+': note } });
	// The watchdog prepared its note queries when it was built, so watch the statements run.
	const statements = Object.getPrototypeOf(database.prepare('SELECT 1')) as StatementSync;
	const queried: string[] = [];
	const spies = (['get', 'all'] as const).map((method) => {
		const run = statements[method] as (...bindings: unknown[]) => never;
		return vi.spyOn(statements, method).mockImplementation(function (
			this: StatementSync,
			...bindings: unknown[]
		) {
			if (/(count, max\(hlc\)|hlc, node, text) .*FROM item_notes/.test(this.sourceSQL))
				queried.push(String(bindings[0]));
			return run.apply(this, bindings);
		});
	});
	try {
		await runtime.watchdog!.inspect(null, new AbortController().signal);
		expect(queried).toContain('second0001');
		expect(queried).not.toContain('first00001');
	} finally {
		for (const spy of spies) spy.mockRestore();
	}
	const item = await runtime.items.handle(
		new Request('http://tracker-fixture.invalid/items/first00001')
	);
	expect(await item.json()).toMatchObject({
		status: 'done',
		notes_log: expect.arrayContaining([
			{ node: 'daniel-primary-mbp', text: note, at: expect.any(String) }
		])
	});
}
