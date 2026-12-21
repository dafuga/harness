import { describe, expect, it } from 'vitest';
import { confirmReceipt } from '../src/workflows/factory-line/modules/confirmReceipt';

const confirm = confirmReceipt({ outcomes: ['sent', 'failed'] });
const parse = (value: unknown) =>
	value && typeof value === 'object' ? (value as { id: string; status: string }) : undefined;
const match = (receipt: { id: string; status: string }) =>
	receipt.id !== 'a' ? undefined : (receipt.status as 'sent' | 'failed');

describe('confirm-receipt', () => {
	it('confirms a listed outcome with its receipt', () => {
		const receipt = { id: 'a', status: 'sent' };
		expect(confirm(receipt, { parse, match })).toEqual({
			confirmed: true,
			outcome: 'sent',
			receipt
		});
	});
	it('never confirms a missing, malformed, unmatched or unlisted receipt', () => {
		for (const value of [null, 'x', { id: 'b', status: 'sent' }, { id: 'a', status: 'queued' }])
			expect(confirm(value, { parse, match })).toEqual({ confirmed: false });
	});
	it('never confirms when a rule throws', () => {
		const boom = () => {
			throw new Error('boom');
		};
		expect(confirm({}, { parse: boom, match })).toEqual({ confirmed: false });
		expect(confirm({}, { parse, match: boom })).toEqual({ confirmed: false });
	});
	it('refuses empty settings', () => {
		expect(() => confirmReceipt({ outcomes: [] })).toThrow('Invalid confirm-receipt settings');
	});
});
