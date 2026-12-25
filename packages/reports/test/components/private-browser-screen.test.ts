import { expect, test } from 'vitest';
import {
	controlSize,
	keyInput,
	pointInput,
	wheelInput
} from '../../src/components/projects-sessions/hub-home/PrivateBrowserScreen';

test('the page gets the size of the space it is shown in', () => {
	const space = { clientWidth: 370, clientHeight: 500 };
	expect(controlSize(390, space)).toEqual({ width: 370, height: 350 });
	expect(controlSize(1440, { clientWidth: 5000, clientHeight: 90 })).toEqual({
		width: 1600,
		height: 200
	});
});

test('taps are fractions of the picture, and shortcuts stay with the person', () => {
	const box = { left: 10, top: 20, width: 200, height: 100 };
	expect(pointInput({ clientX: 110, clientY: 45 }, box)).toEqual({ type: 'tap', x: 0.5, y: 0.25 });
	expect(pointInput({ clientX: 5, clientY: 45 }, box)).toBeNull();
	expect(wheelInput({ clientX: 110, clientY: 70, deltaX: 0, deltaY: 9e9 }, box)).toMatchObject({
		dy: 5000
	});
	const key = (name: string, extra = {}) =>
		keyInput({
			key: name,
			shiftKey: false,
			ctrlKey: false,
			metaKey: false,
			isComposing: false,
			...extra
		});
	expect(key('é')).toEqual({ type: 'text', text: 'é' });
	expect(key('Tab', { shiftKey: true })).toEqual({ type: 'key', key: 'BackTab' });
	expect([key('r', { metaKey: true }), key('F5'), key('Shift')]).toEqual([null, null, null]);
});
