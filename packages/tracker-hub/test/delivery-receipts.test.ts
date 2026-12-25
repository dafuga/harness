import { expect, it } from 'vitest';
import {
	compareModelPolicyReceipt,
	isModelPolicyReceipt,
	modelPolicyReceiptBody
} from '../src/lib/projects-sessions/model-status';

const expected = { version: 3, hash: 'fnv1a-00000003', operation: 'op-3', node: 'computer-a' };
const applied = { ...expected, status: 'applied' as const };

it('counts only an applied receipt as delivered', () => {
	expect(compareModelPolicyReceipt(applied, expected)).toEqual({
		ok: true,
		state: 'applied',
		status: 200,
		version: 3,
		hash: 'fnv1a-00000003',
		verified: true
	});
	for (const status of ['rejected', 'unconfirmed'] as const)
		expect(compareModelPolicyReceipt({ ...applied, status }, expected)).toMatchObject({
			ok: false,
			state: status,
			verified: true
		});
});

it.each([
	[{ version: 2 }, 'policy receipt identity mismatch'],
	[{ hash: 'fnv1a-00000002' }, 'policy receipt identity mismatch'],
	[{ operation: 'op-2' }, 'policy receipt identity mismatch'],
	[{ node: 'computer-b' }, 'policy receipt identity mismatch'],
	[{ generation: 1 }, 'stale fence generation'],
	[{ generation: undefined }, 'stale fence generation']
])('refuses a receipt that differs from the delivery %#', (change, error) => {
	const fenced = { ...expected, generation: 2 };
	const receipt = { ...applied, generation: 2, ...change };
	expect(compareModelPolicyReceipt(receipt, fenced)).toEqual({
		ok: false,
		state: 'unconfirmed',
		status: 409,
		error,
		verified: false
	});
});

it('recognises a complete receipt and nothing less', () => {
	expect(isModelPolicyReceipt(applied)).toBe(true);
	expect(isModelPolicyReceipt({ ...applied, generation: 0 })).toBe(true);
	for (const change of [
		{ version: 0 },
		{ version: '3' },
		{ hash: ' ' },
		{ operation: undefined },
		{ node: 7 },
		{ generation: -1 },
		{ status: 'delivered' }
	])
		expect(isModelPolicyReceipt({ ...applied, ...change }), JSON.stringify(change)).toBe(false);
	for (const value of [null, undefined, 'applied', []])
		expect(isModelPolicyReceipt(value)).toBe(false);
});

it('keeps the signed text the same whatever order the fields arrive in', () => {
	const text =
		'{"version":3,"hash":"fnv1a-00000003","operation":"op-3","node":"computer-a","status":"applied"}';
	expect(modelPolicyReceiptBody(applied)).toBe(text);
	expect(modelPolicyReceiptBody({ status: 'applied', ...expected })).toBe(text);
	expect(modelPolicyReceiptBody({ ...applied, generation: 2 })).toContain('"generation":2');
});
