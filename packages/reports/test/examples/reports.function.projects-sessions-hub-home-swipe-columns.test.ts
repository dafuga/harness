import { test } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import { swipeColumns } from '../../src/components/projects-sessions/hub-home/swipeColumns';
import type { SwipeColumnsOptions } from '../../src/components/projects-sessions/hub-home/swipeColumns.types';
import type { SwipeGesture } from '../../src/components/projects-sessions/hub-home/hubBoardSwipe.types';

const UNIT_ID = 'reports.function.projects-sessions-hub-home-swipe-columns';

function pointer(
	type: string,
	init: { id?: number; kind?: string; primary?: boolean; x: number; y: number }
) {
	return Object.assign(new Event(type), {
		pointerId: init.id ?? 1,
		pointerType: init.kind ?? 'touch',
		isPrimary: init.primary ?? true,
		clientX: init.x,
		clientY: init.y
	});
}

/** Creates a fake node and the action, dispatches each step and returns what was reported. */
function replay(
	setup: { touchAction?: string; enabled?: boolean },
	steps: Array<
		| ['wait', number]
		| ['update', boolean]
		| ['destroy']
		| ['pointerdown' | 'pointerup' | 'pointercancel', Parameters<typeof pointer>[1]]
	>
): { touchAction: string; reports: SwipeGesture[] } {
	const node = Object.assign(new EventTarget(), {
		tagName: 'DIV',
		style: { touchAction: setup.touchAction ?? 'auto' }
	}) as unknown as HTMLElement;
	const clock = { time: 1000 };
	const reports: SwipeGesture[] = [];
	const options = (enabled: boolean): SwipeColumnsOptions => ({
		onswipe: (gesture) => reports.push(gesture),
		now: () => clock.time,
		enabled
	});
	const action = swipeColumns(node, options(setup.enabled ?? true));
	for (const step of steps) {
		if (step[0] === 'wait') {
			clock.time += step[1];
		} else if (step[0] === 'update') {
			action.update(options(step[1]));
		} else if (step[0] === 'destroy') {
			action.destroy();
		} else {
			node.dispatchEvent(pointer(step[0], step[1]));
		}
	}
	return { touchAction: node.style.touchAction, reports };
}

const TOUCH_LEFT: Parameters<typeof replay>[1] = [
	['pointerdown', { x: 300, y: 200 }],
	['wait', 180],
	['pointerup', { x: 210, y: 204 }]
];
const SECOND_UP: Parameters<typeof replay>[1] = [
	...TOUCH_LEFT,
	['wait', 50],
	['pointerup', { x: 210, y: 204 }]
];
const PEN_RIGHT: Parameters<typeof replay>[1] = [
	['pointerdown', { x: 100, y: 100, kind: 'pen' }],
	['wait', 250],
	['pointerup', { x: 190, y: 90, kind: 'pen' }]
];
const MOUSE_SWIPE: Parameters<typeof replay>[1] = [
	['pointerdown', { x: 300, y: 200, kind: 'mouse' }],
	['wait', 180],
	['pointerup', { x: 210, y: 204, kind: 'mouse' }]
];
const SECOND_FINGER: Parameters<typeof replay>[1] = [
	['pointerdown', { x: 300, y: 200 }],
	['wait', 50],
	['pointerdown', { x: 150, y: 150, id: 2, primary: false }],
	['wait', 20],
	['pointerup', { x: 150, y: 150, id: 2 }],
	['wait', 110],
	['pointerup', { x: 210, y: 204 }]
];
const CANCELLED_TOUCH: Parameters<typeof replay>[1] = [
	['pointerdown', { x: 300, y: 200 }],
	['wait', 40],
	['pointercancel', { x: 300, y: 200 }],
	['wait', 140],
	['pointerup', { x: 210, y: 204 }]
];
const OTHER_POINTER_UP: Parameters<typeof replay>[1] = [
	['pointerdown', { x: 300, y: 200 }],
	['wait', 40],
	['pointerup', { x: 100, y: 100, id: 7 }],
	['wait', 140],
	['pointerup', { x: 210, y: 204 }]
];
const TURN_OFF_THEN_SWIPE: Parameters<typeof replay>[1] = [['update', false], ...TOUCH_LEFT];
const TURN_OFF_THEN_ON_THEN_SWIPE: Parameters<typeof replay>[1] = [
	['update', false],
	['update', true],
	...TOUCH_LEFT
];
const DESTROY_THEN_SWIPE: Parameters<typeof replay>[1] = [['destroy'], ...TOUCH_LEFT];
const LEFT_SWIPE = [{ dx: -90, dy: 4, ms: 180 }];

test('A single-finger swipe reports its travel and time once', () => {
	expect(replay({ touchAction: 'auto' }, []).touchAction).toBe('pan-y');
	const cases = [
		{ name: 'touch swipe left', input: { steps: TOUCH_LEFT }, output: LEFT_SWIPE },
		{ name: 'a second up reports nothing more', input: { steps: SECOND_UP }, output: LEFT_SWIPE },
		{ name: 'pen swipe right', input: { steps: PEN_RIGHT }, output: [{ dx: 90, dy: -10, ms: 250 }] }
	];
	for (const item of cases) {
		expect(replay({}, item.input.steps).reports).toEqual(item.output);
	}
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'swipeColumns',
			state: 'a-single-finger-swipe-reports-its-travel-and-time-once',
			evidence: 'examples-cases',
			file: 'a-single-finger-swipe-reports-its-travel-and-time-once.json'
		},
		cases
	);
});

test('Mouse, second-finger and cancelled pointers report nothing', () => {
	const cases = [
		{ name: 'mouse down and up', input: { steps: MOUSE_SWIPE }, output: [] },
		{ name: 'second finger drops the touch', input: { steps: SECOND_FINGER }, output: [] },
		{ name: 'cancelled touch', input: { steps: CANCELLED_TOUCH }, output: [] },
		{ name: 'up for another pointer', input: { steps: OTHER_POINTER_UP }, output: LEFT_SWIPE }
	];
	for (const item of cases) {
		expect(replay({}, item.input.steps).reports).toEqual(item.output);
	}
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'swipeColumns',
			state: 'mouse-second-finger-and-cancelled-pointers-report-nothing',
			evidence: 'examples-cases',
			file: 'mouse-second-finger-and-cancelled-pointers-report-nothing.json'
		},
		cases
	);
});

test('Turning the action off or destroying it stops reports and restores touch-action', () => {
	expect(replay({ touchAction: 'manipulation' }, []).touchAction).toBe('pan-y');
	const manipulation = { touchAction: 'manipulation' };
	const cases = [
		{
			name: 'turned off with update restores the saved touch-action and reports nothing',
			input: { setup: manipulation, steps: TURN_OFF_THEN_SWIPE },
			output: { touchAction: 'manipulation', reports: [] }
		},
		{
			name: 'turned back on sets pan-y and the next swipe reports',
			input: { setup: manipulation, steps: TURN_OFF_THEN_ON_THEN_SWIPE },
			output: { touchAction: 'pan-y', reports: LEFT_SWIPE }
		},
		{
			name: 'created with enabled false never sets pan-y',
			input: { setup: { touchAction: 'manipulation', enabled: false }, steps: TOUCH_LEFT },
			output: { touchAction: 'manipulation', reports: [] }
		},
		{
			name: 'destroy restores the saved touch-action and reports nothing',
			input: { setup: manipulation, steps: DESTROY_THEN_SWIPE },
			output: { touchAction: 'manipulation', reports: [] }
		}
	];
	for (const item of cases) {
		expect(replay(item.input.setup, item.input.steps)).toEqual(item.output);
	}
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'swipeColumns',
			state: 'turning-the-action-off-or-destroying-it-stops-reports-and-restores-touch-action',
			evidence: 'examples-cases',
			file: 'turning-the-action-off-or-destroying-it-stops-reports-and-restores-touch-action.json'
		},
		cases
	);
});
