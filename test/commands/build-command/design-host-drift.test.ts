import { describe, expect, test } from 'vitest';
import type { DesignElement } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { hostTextDrift } from '../../../src/commands/development-tooling/build-command/designHostDrift';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
type Box = ReturnType<typeof box>;
const element = (id: string, tag: string, text: string, rect: Box): DesignElement => ({
	...{ id, parent: 'e195', tag, role: '', label: '', text },
	rect
});
const move = (id: string, plan: Box, now?: Box) => ({ id, plan, ...(now ? { now } : {}) });

/**
 * HubConfirmAnswerDialog plan run-SVGmqz, drawn on the Mac with Inter, read again on dcnuc3 with
 * Inter 4.1: every box keeps its place and height, but text draws 1-4px wider, so the runs after a
 * wider run on its line, and right-aligned buttons, shift by what came before them.
 */
const plan = [
	element('e196', 'h2', 'Confirm answer', box(547, 392, 130, 23)),
	element('t7', 'text', 'This is a', box(505, 437, 57, 18)),
	element('e199', 'span', '{decision kind}', box(561, 437, 101, 18)),
	element('t8', 'text', 'decision. Answer', box(662, 437, 118, 18)),
	element('e200', 'span', '{option label}', box(779, 437, 91, 18)),
	element('t9', 'text', '?', box(869, 437, 8, 18)),
	element('e208', 'button', 'Cancel', box(713, 545, 79, 34)),
	element('e209', 'button', 'Confirm answer', box(801, 545, 134, 34)),
	element('e210', 'div', '', box(480, 300, 480, 228))
];
const confirm = [
	move('e196', box(547, 392, 130, 23), box(547, 392, 133, 23)),
	move('t7', box(505, 437, 57, 18), box(505, 437, 59, 18)),
	move('t8', box(662, 437, 118, 18), box(666, 437, 122, 18)),
	move('t9', box(869, 437, 8, 18), box(879, 437, 8, 18)),
	move('e199', box(561, 437, 101, 18), box(563, 437, 104, 18)),
	move('e200', box(779, 437, 91, 18), box(787, 437, 93, 18)),
	move('e208', box(713, 545, 79, 34), box(712, 545, 79, 34)),
	move('e209', box(801, 545, 134, 34), box(800, 545, 135, 34))
];
const elsewhere = { plan: 'daniel-primary-mbp', here: 'dcnuc3' };

describe('text a plan measured on another computer, read again here', () => {
	test('drawn wider by that host fonts only is host text drift, not moved', () => {
		const split = hostTextDrift(plan, confirm, elsewhere);
		expect(split.moved).toEqual([]);
		expect(split.drift.map(({ id }) => id)).toEqual(confirm.map(({ id }) => id));
		// A plan made before its host was recorded was measured on some other computer.
		expect(hostTextDrift(plan, confirm, { here: 'dcnuc3' }).moved).toEqual([]);
	});

	test('measured on this same computer still has to match exactly', () => {
		const same = hostTextDrift(plan, confirm, { plan: 'dcnuc3', here: 'dcnuc3' });
		expect(same).toEqual({ moved: confirm, drift: [] });
	});

	test('a box, a height, a line or a width past 4px is still moved', () => {
		const wider = move('e196', box(547, 392, 130, 23), box(547, 392, 135, 23));
		const taller = move('e208', box(713, 545, 79, 34), box(713, 545, 79, 36));
		const lower = move('t7', box(505, 437, 57, 18), box(505, 439, 58, 18));
		const shifted = move('e196', box(547, 392, 130, 23), box(560, 392, 131, 23));
		const frame = move('e210', box(480, 300, 480, 228), box(480, 300, 482, 228));
		const gone = move('t9', box(869, 437, 8, 18));
		for (const one of [wider, taller, lower, shifted, frame, gone])
			expect(hostTextDrift(plan, [one], elsewhere)).toEqual({ moved: [one], drift: [] });
	});

	test('a run shifts along its line by no more than the text drawn wider on that line', () => {
		const line = confirm.filter(({ plan: rect }) => rect.y === 437);
		const far = { ...line[2], now: box(890, 437, 8, 18) };
		const split = hostTextDrift(plan, [...line.slice(0, 2), far, ...line.slice(3)], elsewhere);
		expect(split.moved).toEqual([far]);
	});
});
