import { test } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import { swipeColumns } from '../../src/components/projects-sessions/hub-home/swipeColumns';
import type { SwipeColumnsOptions } from '../../src/components/projects-sessions/hub-home/swipeColumns.types';
import type { SwipeGesture } from '../../src/components/projects-sessions/hub-home/hubBoardSwipe.types';

const UNIT_ID = 'reports.function.projects-sessions-hub-home-swipe-columns';

function fakeNode(touchAction = 'auto') {
	return Object.assign(new EventTarget(), {
		tagName: 'DIV',
		style: { touchAction }
	}) as unknown as HTMLElement;
}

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

function optionsFor(
	seen: SwipeGesture[],
	clock: { time: number },
	enabled = true
): SwipeColumnsOptions {
	return {
		onswipe: (gesture) => {
			seen.push(gesture);
		},
		now: () => clock.time,
		enabled
	};
}

function play(
	node: HTMLElement,
	clock: { time: number },
	steps: Array<{
		type: string;
		pointerId: number;
		pointerType: string;
		clientX: number;
		clientY: number;
		elapsedMs: number;
		isPrimary?: boolean;
	}>
): void {
	for (const step of steps) {
		clock.time += step.elapsedMs;
		node.dispatchEvent(
			pointer(step.type, {
				id: step.pointerId,
				kind: step.pointerType,
				primary: step.isPrimary,
				x: step.clientX,
				y: step.clientY
			})
		);
	}
}

function runSteps(steps: Parameters<typeof play>[2]): SwipeGesture[] {
	const node = fakeNode();
	const clock = { time: 1000 };
	const seen: SwipeGesture[] = [];
	swipeColumns(node, optionsFor(seen, clock));
	play(node, clock, steps);
	return seen;
}

const TOUCH_SWIPE_LEFT = [
	{
		type: 'pointerdown',
		pointerId: 1,
		pointerType: 'touch',
		clientX: 300,
		clientY: 200,
		elapsedMs: 0
	},
	{
		type: 'pointerup',
		pointerId: 1,
		pointerType: 'touch',
		clientX: 210,
		clientY: 204,
		elapsedMs: 180
	}
];

const SECOND_UP_OF_TOUCH = {
	type: 'pointerup',
	pointerId: 1,
	pointerType: 'touch',
	clientX: 210,
	clientY: 204,
	elapsedMs: 50
};

const PEN_SWIPE_RIGHT = [
	{
		type: 'pointerdown',
		pointerId: 1,
		pointerType: 'pen',
		clientX: 100,
		clientY: 100,
		elapsedMs: 0
	},
	{ type: 'pointerup', pointerId: 1, pointerType: 'pen', clientX: 190, clientY: 90, elapsedMs: 250 }
];

const MOUSE_SWIPE = [
	{
		type: 'pointerdown',
		pointerId: 1,
		pointerType: 'mouse',
		clientX: 300,
		clientY: 200,
		elapsedMs: 0
	},
	{
		type: 'pointerup',
		pointerId: 1,
		pointerType: 'mouse',
		clientX: 210,
		clientY: 204,
		elapsedMs: 180
	}
];

const SECOND_FINGER = [
	{
		type: 'pointerdown',
		pointerId: 1,
		pointerType: 'touch',
		clientX: 300,
		clientY: 200,
		elapsedMs: 0
	},
	{
		type: 'pointerdown',
		pointerId: 2,
		pointerType: 'touch',
		clientX: 150,
		clientY: 150,
		elapsedMs: 50,
		isPrimary: false
	},
	{
		type: 'pointerup',
		pointerId: 2,
		pointerType: 'touch',
		clientX: 150,
		clientY: 150,
		elapsedMs: 20
	},
	{
		type: 'pointerup',
		pointerId: 1,
		pointerType: 'touch',
		clientX: 210,
		clientY: 204,
		elapsedMs: 110
	}
];

const CANCELLED_TOUCH = [
	{
		type: 'pointerdown',
		pointerId: 1,
		pointerType: 'touch',
		clientX: 300,
		clientY: 200,
		elapsedMs: 0
	},
	{
		type: 'pointercancel',
		pointerId: 1,
		pointerType: 'touch',
		clientX: 300,
		clientY: 200,
		elapsedMs: 40
	},
	{
		type: 'pointerup',
		pointerId: 1,
		pointerType: 'touch',
		clientX: 210,
		clientY: 204,
		elapsedMs: 140
	}
];

const OTHER_POINTER_UP = [
	{
		type: 'pointerdown',
		pointerId: 1,
		pointerType: 'touch',
		clientX: 300,
		clientY: 200,
		elapsedMs: 0
	},
	{
		type: 'pointerup',
		pointerId: 7,
		pointerType: 'touch',
		clientX: 100,
		clientY: 100,
		elapsedMs: 40
	},
	{
		type: 'pointerup',
		pointerId: 1,
		pointerType: 'touch',
		clientX: 210,
		clientY: 204,
		elapsedMs: 140
	}
];

test('A single-finger swipe reports its travel and time once', () => {
	const node = fakeNode();
	const clock = { time: 1000 };
	const seen: SwipeGesture[] = [];
	swipeColumns(node, optionsFor(seen, clock));
	expect(node.style.touchAction).toBe('pan-y');

	play(node, clock, TOUCH_SWIPE_LEFT);
	expect(seen).toEqual([{ dx: -90, dy: 4, ms: 180 }]);

	play(node, clock, [SECOND_UP_OF_TOUCH]);
	expect(seen).toHaveLength(1);

	play(node, clock, PEN_SWIPE_RIGHT);
	expect(seen).toEqual([
		{ dx: -90, dy: 4, ms: 180 },
		{ dx: 90, dy: -10, ms: 250 }
	]);

	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'swipeColumns',
			state: 'a-single-finger-swipe-reports-its-travel-and-time-once',
			evidence: 'examples-cases',
			file: 'a-single-finger-swipe-reports-its-travel-and-time-once.json'
		},
		[
			{
				name: 'touch swipe left reports travel and time',
				input: { steps: TOUCH_SWIPE_LEFT },
				output: [{ dx: -90, dy: 4, ms: 180 }]
			},
			{
				name: 'a second up for the same pointer reports nothing more',
				input: { steps: [...TOUCH_SWIPE_LEFT, SECOND_UP_OF_TOUCH] },
				output: [{ dx: -90, dy: 4, ms: 180 }]
			},
			{
				name: 'pen swipe right reports travel and time',
				input: { steps: PEN_SWIPE_RIGHT },
				output: [{ dx: 90, dy: -10, ms: 250 }]
			}
		]
	);
});

test('Mouse, second-finger and cancelled pointers report nothing', () => {
	expect(runSteps(MOUSE_SWIPE)).toEqual([]);
	expect(runSteps(SECOND_FINGER)).toEqual([]);
	expect(runSteps(CANCELLED_TOUCH)).toEqual([]);
	expect(runSteps(OTHER_POINTER_UP)).toEqual([{ dx: -90, dy: 4, ms: 180 }]);

	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'swipeColumns',
			state: 'mouse-second-finger-and-cancelled-pointers-report-nothing',
			evidence: 'examples-cases',
			file: 'mouse-second-finger-and-cancelled-pointers-report-nothing.json'
		},
		[
			{ name: 'mouse down and up report nothing', input: { steps: MOUSE_SWIPE }, output: [] },
			{
				name: 'a second finger drops the tracked touch so neither up reports',
				input: { steps: SECOND_FINGER },
				output: []
			},
			{
				name: 'a cancelled touch reports nothing on the later up',
				input: { steps: CANCELLED_TOUCH },
				output: []
			},
			{
				name: 'an up for another pointer leaves the tracked touch to report once',
				input: { steps: OTHER_POINTER_UP },
				output: [{ dx: -90, dy: 4, ms: 180 }]
			}
		]
	);
});

test('Turning the action off or destroying it stops reports and restores touch-action', () => {
	const seen: SwipeGesture[] = [];
	const clock = { time: 1000 };
	const node = fakeNode('manipulation');
	const action = swipeColumns(node, optionsFor(seen, clock));
	expect(node.style.touchAction).toBe('pan-y');

	action.update(optionsFor(seen, clock, false));
	expect(node.style.touchAction).toBe('manipulation');
	play(node, clock, TOUCH_SWIPE_LEFT);
	expect(seen).toEqual([]);

	action.update(optionsFor(seen, clock, true));
	expect(node.style.touchAction).toBe('pan-y');
	play(node, clock, TOUCH_SWIPE_LEFT);
	expect(seen).toEqual([{ dx: -90, dy: 4, ms: 180 }]);

	action.destroy();
	expect(node.style.touchAction).toBe('manipulation');
	play(node, clock, TOUCH_SWIPE_LEFT);
	expect(seen).toHaveLength(1);

	const createdDisabled = fakeNode('manipulation');
	const disabledSeen: SwipeGesture[] = [];
	swipeColumns(createdDisabled, optionsFor(disabledSeen, clock, false));
	expect(createdDisabled.style.touchAction).toBe('manipulation');
	play(createdDisabled, clock, TOUCH_SWIPE_LEFT);
	expect(disabledSeen).toEqual([]);

	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'swipeColumns',
			state: 'turning-the-action-off-or-destroying-it-stops-reports-and-restores-touch-action',
			evidence: 'examples-cases',
			file: 'turning-the-action-off-or-destroying-it-stops-reports-and-restores-touch-action.json'
		},
		[
			{
				name: 'turned off with update restores the saved touch-action and reports nothing',
				input: {
					createdWith: 'manipulation',
					update: { enabled: false },
					steps: TOUCH_SWIPE_LEFT
				},
				output: { touchAction: 'manipulation', reports: [] }
			},
			{
				name: 'turned back on sets pan-y and the next swipe reports',
				input: {
					createdWith: 'manipulation',
					update: { enabled: true },
					steps: TOUCH_SWIPE_LEFT
				},
				output: { touchAction: 'pan-y', reports: [{ dx: -90, dy: 4, ms: 180 }] }
			},
			{
				name: 'created with enabled false never sets pan-y',
				input: {
					createdWith: 'manipulation',
					createdEnabled: false,
					steps: TOUCH_SWIPE_LEFT
				},
				output: { touchAction: 'manipulation', reports: [] }
			},
			{
				name: 'destroy restores the saved touch-action and reports nothing',
				input: {
					createdWith: 'manipulation',
					destroy: true,
					steps: TOUCH_SWIPE_LEFT
				},
				output: { touchAction: 'manipulation', reports: [] }
			}
		]
	);
});
