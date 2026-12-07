import { describe, expect, test } from 'vitest';
import type { DesignElement } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { hostTextDrift } from '../../../src/commands/development-tooling/build-command/designHostDrift';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
type Box = ReturnType<typeof box>;
const element = (
	id: string,
	parent: string,
	[tag, text]: [string, string],
	rect: Box
): DesignElement => ({
	...{ id, parent, tag, role: '', label: '', text },
	rect
});
const move = (id: string, plan: Box, now: Box) => ({ id, plan, now });

/**
 * NewDeviceCodePage plan, drawn on the Mac and read again on dcnuc3 (run-s9Ibfh): the centred h1
 * grows 446 -> 472 (5.8%, 26px, over the 16px width cap) and the row beside the code widens by
 * the sum of its two drifted children (7 + 1 = 8px), more than either child alone.
 */
const plan = [
	element('e4', 'e3', ['h1', 'Enter this code on your iPhone or Mac'], box(497, 80, 446, 34)),
	element('e8', 'e3', ['div', ''], box(300, 200, 190, 24)),
	element('e9', 'e8', ['span', 'Waiting for approval'], box(300, 200, 80, 24)),
	element('e14', 'e8', ['span', 'Expires'], box(390, 200, 100, 24))
];
const drift = [
	move('e4', box(497, 80, 446, 34), box(484, 80, 472, 34)),
	move('e8', box(300, 200, 190, 24), box(296, 200, 198, 24)),
	move('e9', box(300, 200, 80, 24), box(296, 200, 87, 24)),
	move('e14', box(390, 200, 100, 24), box(393, 200, 101, 24))
];
const elsewhere = { plan: 'daniel-primary-mbp', here: 'dcnuc3' };

describe('wide headings and wrappers a plan measured elsewhere, read again here', () => {
	test('a centred heading 5.8% wider and a row as wide as its drifted children are host drift', () => {
		const split = hostTextDrift(plan, drift, elsewhere);
		expect(split.moved).toEqual([]);
		expect(split.drift.map(({ id }) => id)).toEqual(drift.map(({ id }) => id));
	});

	test('the same page measured on this computer still refuses every shift', () => {
		const same = { plan: 'dcnuc3', here: 'dcnuc3' };
		expect(hostTextDrift(plan, drift, same)).toEqual({ moved: drift, drift: [] });
	});

	test('a heading twice as wide is still a moved element', () => {
		const wide = [move('e4', box(497, 80, 446, 34), box(430, 80, 580, 34))];
		expect(hostTextDrift(plan, wide, elsewhere).moved.map(({ id }) => id)).toEqual(['e4']);
	});
});
