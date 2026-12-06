import { describe, expect, test } from 'vitest';
import type { DesignElement } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { hostTextDrift } from '../../../src/commands/development-tooling/build-command/designHostDrift';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
type Box = ReturnType<typeof box>;
const element = (id: string, tag: string, text: string, rect: Box): DesignElement => ({
	...{ id, parent: 'e195', tag, role: '', label: '', text },
	rect
});
const inParent = (parent: string, item: DesignElement): DesignElement => ({ ...item, parent });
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

/**
 * VaultSettingsPage plan run-b4LFtx, measured on Mac.home and rendered again on dcnuc3 (Linux):
 * cross-OS font metrics shift text height/y by 1-2px (e6, e54), widen the h1 by 10px (e54) which
 * shifts its sibling pill and dot right by 10px (e55, t38, e56), and widen shrink-to-fit text
 * wrappers alongside their text children (e76/e77/e78, e86/e87/e88).
 */
const vaultPlan = [
	inParent('e3', element('e6', 'span', 'Harness Hub', box(52, 21, 93, 18))),
	inParent('e53', element('e54', 'h1', 'Vault settings', box(252, 21, 150, 29))),
	inParent('e53', element('e55', 'span', '3 computers trusted', box(413, 14, 153, 28))),
	inParent('e55', element('t38', 'text', '3 computers trusted', box(413, 14, 153, 28))),
	inParent('e55', element('e56', 'i', '', box(424, 25, 7, 6))),
	inParent('e71', element('e76', 'div', '', box(265, 243, 86, 44))),
	inParent('e76', element('e77', 'div', 'Studio Mac', box(265, 243, 86, 24))),
	inParent('e76', element('e78', 'div', 'Active now', box(265, 267, 86, 20))),
	inParent('e81', element('e86', 'div', '', box(448, 243, 109, 44))),
	inParent('e86', element('e87', 'div', 'Atlas Book', box(448, 243, 109, 24))),
	inParent('e86', element('e88', 'div', 'Synced 2 min ago', box(448, 267, 109, 20)))
];
const vaultDrift = [
	move('e6', box(52, 21, 93, 18), box(52, 20, 94, 20)),
	move('e54', box(252, 21, 150, 29), box(252, 20, 160, 30)),
	move('e55', box(413, 14, 153, 28), box(423, 14, 151, 28)),
	move('t38', box(413, 14, 153, 28), box(423, 14, 151, 28)),
	move('e56', box(424, 25, 7, 6), box(434, 25, 7, 6)),
	move('e76', box(265, 243, 86, 44), box(265, 243, 88, 44)),
	move('e77', box(265, 243, 86, 24), box(265, 243, 88, 24)),
	move('e78', box(265, 267, 86, 20), box(265, 267, 88, 20)),
	move('e86', box(448, 243, 109, 44), box(448, 243, 111, 44)),
	move('e87', box(448, 243, 109, 24), box(448, 243, 111, 24)),
	move('e88', box(448, 267, 109, 20), box(448, 267, 111, 20))
];

describe('text a plan measured on another computer, read again here', () => {
	test('drawn wider by that host fonts only is host text drift, not moved', () => {
		const split = hostTextDrift(plan, confirm, elsewhere);
		expect(split.moved).toEqual([]);
		expect(split.drift.map(({ id }) => id)).toEqual(confirm.map(({ id }) => id));
		// A plan made before its host was recorded was measured on some other computer.
		expect(hostTextDrift(plan, confirm, { here: 'dcnuc3' }).moved).toEqual([]);
	});

	test('VaultSettingsPage cross-OS font height/y, heading width, sibling dot and text wrappers are host drift', () => {
		const split = hostTextDrift(vaultPlan, vaultDrift, { plan: 'Mac.home', here: 'dcnuc3' });
		expect(split.moved).toEqual([]);
		expect(split.drift.map(({ id }) => id)).toEqual(vaultDrift.map(({ id }) => id));
		// Same host still requires exact match.
		expect(hostTextDrift(vaultPlan, vaultDrift, { plan: 'Mac.home', here: 'Mac.home' })).toEqual({
			moved: vaultDrift,
			drift: []
		});
	});

	test('measured on this same computer still has to match exactly', () => {
		const same = hostTextDrift(plan, confirm, { plan: 'dcnuc3', here: 'dcnuc3' });
		expect(same).toEqual({ moved: confirm, drift: [] });
	});

	test('a box, a height/y past 3px, a width past font slack, or an independent shift is still moved', () => {
		const wider = move('e196', box(547, 392, 130, 23), box(547, 392, 148, 23));
		const taller = move('e208', box(713, 545, 79, 34), box(713, 545, 79, 38));
		const lower = move('t7', box(505, 437, 57, 18), box(505, 441, 58, 18));
		const shifted = move('e196', box(547, 392, 130, 23), box(560, 392, 131, 23));
		const frame = move('e210', box(480, 300, 480, 228), box(480, 300, 482, 228));
		const gone = move('t9', box(869, 437, 8, 18));
		for (const one of [wider, taller, lower, shifted, frame, gone])
			expect(hostTextDrift(plan, [one], elsewhere)).toEqual({ moved: [one], drift: [] });
	});

	test('wrapper resizing beyond its text children or child icon shifting independently still refuses', () => {
		const host = { plan: 'Mac.home', here: 'dcnuc3' };
		const badWrapper = move('e76', box(265, 243, 86, 44), box(265, 243, 96, 44));
		const badIcon = move('e56', box(424, 25, 7, 6), box(439, 25, 7, 6));
		const resizedIcon = move('e56', box(424, 25, 7, 6), box(434, 25, 10, 6));
		const wrapSplit = hostTextDrift(vaultPlan, [badWrapper, vaultDrift[6], vaultDrift[7]], host);
		expect(wrapSplit.moved).toEqual([badWrapper]);
		const iconShift = hostTextDrift(vaultPlan, [vaultDrift[1], vaultDrift[2], badIcon], host);
		expect(iconShift.moved).toEqual([badIcon]);
		const iconResize = hostTextDrift(vaultPlan, [vaultDrift[1], vaultDrift[2], resizedIcon], host);
		expect(iconResize.moved).toEqual([resizedIcon]);
	});

	test('a run shifts along its line by no more than the text drawn wider on that line', () => {
		const line = confirm.filter(({ plan: rect }) => rect.y === 437);
		const far = { ...line[2], now: box(890, 437, 8, 18) };
		const split = hostTextDrift(plan, [...line.slice(0, 2), far, ...line.slice(3)], elsewhere);
		expect(split.moved).toEqual([far]);
	});
});
