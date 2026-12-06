import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { hostTextDrift } from '../../../src/commands/development-tooling/build-command/designHostDrift';

/**
 * HubWorkDialog plan run-hlgx82 (tracker 9p90sb): measured on the Mac, read again on dcnuc3. Every
 * text line draws 1-2px taller, so each row, the list, and the centred dialog frame grow with the
 * lines and everything below or above them shifts by what the lines before them added. The build
 * refused all 10 parts ("The design's look could not be read for 10 of 10 parts").
 */
const fixture = JSON.parse(
	readFileSync(
		new URL('./fixtures/hub-work-dialog-cross-host-9p90sb/moved.json', import.meta.url),
		'utf8'
	)
);
const elsewhere = { plan: 'MacBook-Pro.local', here: 'dcnuc3' };

describe('cross-host flow drift of stacked text lines', () => {
	test('a dialog whose rows grew with their text lines is host drift, not moved elements', () => {
		const { moved, drift } = hostTextDrift(fixture.plan, fixture.moved, elsewhere);
		expect(moved.map(({ id }: { id: string }) => id)).toEqual([]);
		expect(drift).toHaveLength(fixture.moved.length);
	});

	test('the same dialog measured on one computer keeps exact equality', () => {
		const same = { plan: 'dcnuc3', here: 'dcnuc3' };
		expect(hostTextDrift(fixture.plan, fixture.moved, same).moved).toHaveLength(32);
	});

	test('a box that moves 40px with no text growth to explain it still refuses', () => {
		const moved = fixture.moved.map((item: { id: string; plan: Box; now?: Box }) =>
			item.id === 'e254' ? { ...item, now: { ...item.now!, y: item.plan.y + 40 } } : item
		);
		const result = hostTextDrift(fixture.plan, moved, elsewhere);
		expect(result.moved.map(({ id }: { id: string }) => id)).toContain('e254');
	});

	test('a frame that grew more than its text lines did still refuses', () => {
		const moved = fixture.moved.map((item: { id: string; plan: Box; now?: Box }) =>
			item.id === 'e190'
				? { ...item, now: { ...item.now!, height: item.plan.height + 60 } }
				: item
		);
		const result = hostTextDrift(fixture.plan, moved, elsewhere);
		expect(result.moved.map(({ id }: { id: string }) => id)).toContain('e190');
	});
});

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}
