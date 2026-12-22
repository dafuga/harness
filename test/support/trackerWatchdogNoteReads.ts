import { expect, vi } from 'vitest';
import type { TrackerSlotFixture } from './trackerSlotFixture.types';

export interface WatchdogNoteReadLog {
	stamps: string[];
	rows: string[];
}

export function spyWatchdogNoteReads(
	database: TrackerSlotFixture['database'],
	reads: WatchdogNoteReadLog
) {
	const prepare = database.prepare.bind(database);
	vi.spyOn(database, 'prepare').mockImplementation((sql) => {
		const statement = prepare(sql);
		if (sql.includes('SELECT count(*) AS count, max(hlc) AS hlc FROM item_notes')) {
			const get = statement.get.bind(statement);
			vi.spyOn(statement, 'get').mockImplementation((...bindings) => {
				reads.stamps.push(String(bindings[0]));
				return get(...bindings);
			});
		} else if (sql.includes('SELECT hlc, node, text FROM item_notes')) {
			const all = statement.all.bind(statement);
			vi.spyOn(statement, 'all').mockImplementation((...bindings) => {
				reads.rows.push(String(bindings[0]));
				return all(...bindings);
			});
		}
		return statement;
	});
}

export async function verifyWatchdogNoteReads(
	{ runtime }: TrackerSlotFixture,
	reads: WatchdogNoteReadLog
) {
	const note = 'Archived note about the finished run';
	runtime.store.appendLocal({ itemId: 'first00001', fields: { 'note+': note } });
	reads.stamps.length = 0;
	reads.rows.length = 0;
	await runtime.watchdog!.inspect(null, new AbortController().signal);
	expect(reads.stamps).toContain('second0001');
	expect(reads.stamps).not.toContain('first00001');
	expect(reads.rows).not.toContain('second0001');
	expect(reads.rows).not.toContain('first00001');
	reads.stamps.length = 0;
	reads.rows.length = 0;
	runtime.store.appendLocal({
		itemId: 'second0001',
		fields: { 'note+': 'Active note about the running task' }
	});
	await runtime.watchdog!.inspect(null, new AbortController().signal);
	expect(reads.rows).toContain('second0001');
	expect(reads.rows).not.toContain('first00001');
	expect(reads.stamps).not.toContain('first00001');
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
