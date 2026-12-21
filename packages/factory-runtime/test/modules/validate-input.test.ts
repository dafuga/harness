import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { validateInput } from '../../src/modules/validateInput';

const item = validateInput({ schema: z.strictObject({ id: z.string().min(1) }) });

describe('validate-input', () => {
	it('returns the typed value', () => {
		expect(item.json('{"id":"a"}')).toEqual({ id: 'a' });
		expect(item.value({ id: 'b' })).toEqual({ id: 'b' });
	});
	it('refuses extra keys, wrong types and unreadable text', () => {
		for (const text of ['{"id":"a","x":1}', '{"id":""}', 'not json', 'null'])
			expect(item.json(text)).toBeUndefined();
	});
	it('refuses missing or unknown settings', () => {
		expect(() => validateInput({} as never)).toThrow('Invalid validate-input settings');
		expect(() => validateInput({ schema: z.string(), cap: 1 } as never)).toThrow();
	});
});
