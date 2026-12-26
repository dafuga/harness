import { expect, test } from 'vitest';
import {
	browserMethods,
	mutationMethods,
	projectlessMethods,
	remoteMethods,
	RemoteBrowserValidator,
	WireMessageValidator
} from '../../src/index';

const validator = new RemoteBrowserValidator();
const lease = '0f0e0d0c-1111-4222-8333-444455556666';
const page = '0123456789abcdef';
const inputs = (events: unknown, extra = {}) =>
	validator.inputs({ lease, page, sequence: 1, events, ...extra });

test('no computer offers the browser calls, and none is remembered for a repeat', () => {
	for (const method of browserMethods)
		for (const list of [
			remoteMethods,
			projectlessMethods,
			mutationMethods
		] as (readonly string[])[])
			expect(list).not.toContain(method);
	const request = {
		type: 'request',
		id: crypto.randomUUID(),
		method: 'browserFrame',
		input: { after: 0 }
	};
	expect(new WireMessageValidator().request(JSON.stringify(request)).method).toBe('browserFrame');
});

test('a viewer cannot name a browser when it asks for a page to be loaded another way', () => {
	expect(() => validator.empty({})).not.toThrow();
	expect(() => validator.empty({ browser: 'full' })).toThrow('The request was not understood.');
});

test('control and input take exact, bounded shapes', () => {
	const size = { width: 390, height: 500 };
	expect(validator.control({ action: 'take', size })).toEqual({ action: 'take', size });
	expect(validator.control({ action: 'extend', lease })).toEqual({ action: 'extend', lease });
	expect(validator.after({ after: 3 })).toBe(3);
	const events = [
		{ type: 'tap', x: 0, y: 1 },
		{ type: 'scroll', x: 0.5, y: 0.5, dx: 0, dy: -40 },
		{ type: 'text', text: 'héllo 👋' },
		{ type: 'key', key: 'Enter' },
		{ type: 'page', to: 'back' }
	];
	expect(inputs(events)).toEqual({ lease, page, sequence: 1, events });
});

test.each([
	() => validator.after({ after: -1 }),
	() => validator.control({ action: 'take', size: { width: 9000, height: 500 } }),
	() => validator.control({ action: 'take', size: { width: 390, height: 500 }, lease }),
	() => validator.control({ action: 'handBack', lease: 'mine' }),
	() => validator.control(null),
	() => inputs([]),
	() => inputs(Array(33).fill({ type: 'key', key: 'Tab' })),
	() => inputs([{ type: 'tap', x: 1.1, y: 0 }]),
	() => inputs([{ type: 'tap', x: 0, y: 0, button: 'right' }]),
	() => inputs([{ type: 'text', text: 'line\nbreak' }]),
	() => inputs([{ type: 'text', text: 'x'.repeat(513) }]),
	() => inputs([{ type: 'key', key: 'F12' }]),
	() => inputs([{ type: 'page', to: 'https://elsewhere.example' }]),
	() => inputs([{ type: 'toString' }]),
	() => inputs([null]),
	() => inputs([{ type: 'key', key: 'Tab' }], { sequence: 0 }),
	() => inputs([{ type: 'key', key: 'Tab' }], { page: undefined }),
	() => inputs([{ type: 'key', key: 'Tab' }], { page: 'any' })
])('refuses malformed browser input %#', (run) => {
	expect(run).toThrow('The request was not understood.');
});
