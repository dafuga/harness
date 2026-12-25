import { describe, expect, it } from 'vitest';
import { rememberOnDevice } from '../src/workflows/factory-line/modules/rememberOnDevice';

function memory(saved: Record<string, string> = {}) {
	const store = {
		saved,
		getItem: (key: string) => saved[key] ?? null,
		setItem: (key: string, value: string) => void (saved[key] = value)
	};
	return { saved, open: () => store };
}
const blocked = () => {
	throw new Error('SecurityError');
};
const json = rememberOnDevice({ format: 'json' });
const text = rememberOnDevice({ format: 'text' });

describe('remember-on-device', () => {
	it('round-trips json and text', () => {
		const { saved, open } = memory();
		expect(json.write(open, 'a', { n: 1 })).toBe(true);
		expect(text.write(open, 'b', 'work')).toBe(true);
		expect(saved).toEqual({ a: '{"n":1}', b: 'work' });
		expect(json.read(open, 'a')).toEqual({ n: 1 });
		expect(text.read(open, 'b')).toBe('work');
	});
	it('gives null and false with no key, no store or blocked storage', () => {
		const { saved, open } = memory({ a: '1' });
		for (const [store, key] of [
			[open, null],
			[() => null, 'a'],
			[() => undefined, 'a'],
			[blocked, 'a']
		] as const) {
			expect(json.read(store, key)).toBeNull();
			expect(json.write(store, key, 2)).toBe(false);
		}
		expect(saved).toEqual({ a: '1' });
	});
	it('survives a store that throws on use', () => {
		const open = () => ({ getItem: blocked, setItem: blocked });
		expect(json.read(open, 'a')).toBeNull();
		expect(json.write(open, 'a', 1)).toBe(false);
	});
	it('reads damaged, missing, empty and stored null as stated', () => {
		const { open } = memory({ bad: '{', empty: '', none: 'null' });
		expect(json.read(open, 'bad')).toBeNull();
		expect(json.read(open, 'gone')).toBeNull();
		expect(json.read(open, 'empty')).toBeNull();
		expect(json.read(open, 'none')).toBeNull();
		expect(text.read(open, 'empty')).toBe('');
	});
	it('refuses a value it cannot store', () => {
		const { saved, open } = memory();
		const loop: { self?: unknown } = {};
		loop.self = loop;
		expect(json.write(open, 'a', loop)).toBe(false);
		expect(json.write(open, 'a', undefined)).toBe(false);
		expect(text.write(open, 'a', 3)).toBe(false);
		expect(saved).toEqual({});
	});
	it.each([{}, { format: 'xml' }, { format: 'json', limit: 5 }])(
		'refuses the settings %j',
		(settings) => {
			expect(() => rememberOnDevice(settings as never)).toThrow(
				'Invalid remember-on-device settings'
			);
		}
	);
});
