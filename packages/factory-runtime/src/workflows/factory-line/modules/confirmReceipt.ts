// @harness-uid u_udqcz32fnl
import { z } from 'zod';
import type { ReceiptResult, ReceiptRules } from './confirmReceipt.types';
import { moduleSettings } from './moduleSettings';

const schema = z.strictObject({ outcomes: z.array(z.string().min(1)).min(1) });

/** A missing, malformed, throwing or unlisted outcome is never a success. */
export function confirmReceipt<O extends string>(settings: { outcomes: readonly O[] }) {
	moduleSettings('confirm-receipt', schema, settings);
	return <R>(value: unknown, rules: ReceiptRules<R, O>): ReceiptResult<R, O> => {
		try {
			const receipt = rules.parse(value);
			if (receipt === undefined) return { confirmed: false };
			const outcome = rules.match(receipt);
			return outcome !== undefined && settings.outcomes.includes(outcome)
				? { confirmed: true, outcome, receipt }
				: { confirmed: false };
		} catch {
			return { confirmed: false };
		}
	};
}
