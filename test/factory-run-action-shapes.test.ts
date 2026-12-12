import { expect, test } from 'vitest';
import {
	actionRequestReason,
	liveActionShape
} from '../src/commands/development-tooling/factory-command/factoryActionShapes';

const action = 'playwright.launch:launch';
const html = '<main>Cart</main>';
const board = { html, artboard: true, width: 834, height: 1194 };

test('declares both viewport dimensions and preserves width-only document captures', () => {
	expect(liveActionShape(action)).toEqual({
		takes: ['html', 'width?', 'height?', 'artboard?'],
		returns: ['png', 'format']
	});
	for (const request of [{ html }, { html, width: 390 }, board])
		expect(actionRequestReason({ action, request })).toBeUndefined();
});

test.each([
	{ width: undefined },
	{ height: undefined },
	{ height: '1194' },
	{ width: '834' },
	{ width: 1.2 },
	{ height: 8193 }
])('artboards require two supported numeric dimensions (%o)', (patch) => {
	expect(actionRequestReason({ action, request: { ...board, ...patch } })).toMatch(
		/width and height/
	);
});
