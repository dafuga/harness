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
			item.id === 'e190' ? { ...item, now: { ...item.now!, height: item.plan.height + 60 } } : item
		);
		const result = hostTextDrift(fixture.plan, moved, elsewhere);
		expect(result.moved.map(({ id }: { id: string }) => id)).toContain('e190');
	});
});

/**
 * HubAgentsDialog plan run-O88zGU (tracker zvyn3db5n5, GH #1294): measured on Mac.home and read
 * again on another host whose fonts wrap e256 onto one extra line (+22px, e255 512x85 -> 512x107),
 * shifting the messages below by +22px, and widen e270 ("Chief of Staff") so flex-1 e271 (<input>)
 * yields 4px on the same row.
 */
const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height });
const el = (id: string, parent: string, [tag, text]: [string, string], rect: Box) => ({
	...{ id, parent, tag, role: '', label: '', text },
	rect
});
const agentsPlan = [
	el('e251', 'e245', ['div', ''], box(521, 203, 758, 559)),
	el('e255', 'e251', ['div', ''], box(545, 300, 512, 85)),
	el(
		'e256',
		'e255',
		[
			'p',
			'Grok Bot finished the staging call tests: 6 of 6 passed. Approve the Nudge production window for Sat 09:00? Rollback is the previous deploy.'
		],
		box(545, 300, 512, 67)
	),
	el('e257', 'e255', ['time', '22:26'], box(545, 371, 39, 14)),
	el('e258', 'e251', ['div', ''], box(913, 398, 342, 64)),
	el(
		'e259',
		'e258',
		['p', 'What changed since the last production deploy?'],
		box(913, 398, 342, 46)
	),
	el('e260', 'e258', ['time', '22:27'], box(1217, 448, 38, 14)),
	el('e261', 'e251', ['div', ''], box(545, 475, 512, 85)),
	el(
		'e262',
		'e261',
		['p', 'Two commits: carrier-busy retry and a copy fix. Both have passed.'],
		box(545, 475, 512, 67)
	),
	el('e263', 'e261', ['time', '22:28'], box(545, 546, 39, 14)),
	el('e268', 'e267', ['div', ''], box(545, 827, 710, 50)),
	el('e269', 'e268', ['div', ''], box(552, 838, 101, 28)),
	el('e270', 'e269', ['span', 'Chief of Staff'], box(552, 838, 101, 28)),
	el('e271', 'e268', ['input', ''], box(662, 834, 540, 36))
];
const agentsMoved = [
	{ id: 'e255', plan: box(545, 300, 512, 85), now: box(545, 301, 512, 107) },
	{ id: 'e256', plan: box(545, 300, 512, 67), now: box(545, 301, 512, 89) },
	{ id: 'e257', plan: box(545, 371, 39, 14), now: box(545, 394, 39, 14) },
	{ id: 'e258', plan: box(913, 398, 342, 64), now: box(913, 421, 342, 64) },
	{ id: 'e259', plan: box(913, 398, 342, 46), now: box(913, 421, 342, 46) },
	{ id: 'e260', plan: box(1217, 448, 38, 14), now: box(1217, 471, 38, 14) },
	{ id: 'e261', plan: box(545, 475, 512, 85), now: box(545, 498, 512, 85) },
	{ id: 'e262', plan: box(545, 475, 512, 67), now: box(545, 498, 512, 67) },
	{ id: 'e263', plan: box(545, 546, 39, 14), now: box(545, 569, 39, 14) },
	{ id: 'e269', plan: box(552, 838, 101, 28), now: box(552, 838, 105, 28) },
	{ id: 'e270', plan: box(552, 838, 101, 28), now: box(552, 838, 105, 28) },
	{ id: 'e271', plan: box(662, 834, 540, 36), now: box(666, 834, 536, 36) }
];

describe('cross-host text wrap and flex sibling drift (HubAgentsDialog zvyn3db5n5)', () => {
	const macToLinux = { plan: 'Mac.home', here: 'dcnuc3' };

	test('a wrapped message paragraph, messages shifted below it, and flex-1 input are host drift', () => {
		const { moved, drift } = hostTextDrift(agentsPlan, agentsMoved, macToLinux);
		expect(moved.map(({ id }) => id)).toEqual([]);
		expect(drift).toHaveLength(agentsMoved.length);
	});

	test('the same wrap measured on the same computer still refuses', () => {
		const same = { plan: 'Mac.home', here: 'Mac.home' };
		expect(hostTextDrift(agentsPlan, agentsMoved, same).moved).toHaveLength(agentsMoved.length);
	});

	test('an input resizing further than its row text drifted still refuses', () => {
		const bad = agentsMoved.map((item) =>
			item.id === 'e271' ? { ...item, now: box(682, 834, 520, 36) } : item
		);
		expect(hostTextDrift(agentsPlan, bad, macToLinux).moved.map(({ id }) => id)).toEqual(['e271']);
	});
});

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}
