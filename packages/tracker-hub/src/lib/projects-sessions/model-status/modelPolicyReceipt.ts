import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import type {
	ExpectedModelPolicyDelivery,
	ModelPolicyReceiptCheck,
	ModelPolicyReceiptFields
} from './modelPolicyReceipt.types';

export const modelPolicyReceiptPath = '/sync/model-status/receipt';

const statuses: readonly unknown[] = ['applied', 'rejected', 'unconfirmed'];
const confirmPolicy = confirmReceipt({ outcomes: ['applied', 'rejected', 'unconfirmed'] });
const nonEmpty = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
const wholeNumber = (value: unknown, least: number) =>
	Number.isSafeInteger(value) && Number(value) >= least;

export function refuseModelPolicyReceipt(
	status: 400 | 401 | 409,
	error: string
): ModelPolicyReceiptCheck {
	return { ok: false, state: 'unconfirmed', status, error, verified: false };
}

/** Whether a value carries every receipt field. Its signature is checked elsewhere. */
export function isModelPolicyReceipt(value: unknown): value is ModelPolicyReceiptFields {
	if (!value || typeof value !== 'object') return false;
	const receipt = value as Record<string, unknown>;
	return (
		wholeNumber(receipt.version, 1) &&
		nonEmpty(receipt.hash) &&
		nonEmpty(receipt.operation) &&
		nonEmpty(receipt.node) &&
		(receipt.generation === undefined || wholeNumber(receipt.generation, 0)) &&
		statuses.includes(receipt.status)
	);
}

/** The exact text a computer signs. */
export function modelPolicyReceiptBody(receipt: ModelPolicyReceiptFields): string {
	const { version, hash, operation, node, generation, status } = receipt;
	const fence = generation === undefined ? {} : { generation };
	return JSON.stringify({ version, hash, operation, node, ...fence, status });
}

/** Judge a receipt from an authenticated computer against the table now published. */
export function judgeModelPolicyReceipt(
	receipt: unknown,
	current: { version: number; hash: string; operation: string } | undefined,
	node: string
): ModelPolicyReceiptCheck {
	if (!isModelPolicyReceipt(receipt))
		return refuseModelPolicyReceipt(400, 'missing or malformed policy delivery receipt');
	if (!current) return refuseModelPolicyReceipt(409, 'no table published');
	const { version, hash, operation } = current;
	return compareModelPolicyReceipt(receipt, { version, hash, operation, node });
}

/** Compare a receipt whose signature already passed. Only "applied" counts as delivered. */
export function compareModelPolicyReceipt(
	receipt: ModelPolicyReceiptFields,
	expected: ExpectedModelPolicyDelivery
): ModelPolicyReceiptCheck {
	const { version, hash, operation, node, generation } = expected;
	const result = confirmPolicy(receipt, {
		parse: (value) => (isModelPolicyReceipt(value) ? value : undefined),
		match: (value) =>
			value.version === version &&
			value.hash === hash &&
			value.operation === operation &&
			value.node === node
				? value.status
				: undefined
	});
	if (!result.confirmed) return refuseModelPolicyReceipt(409, 'policy receipt identity mismatch');
	if (generation !== undefined && receipt.generation !== generation) {
		return refuseModelPolicyReceipt(409, 'stale fence generation');
	}
	const state = result.outcome;
	return { ok: state === 'applied', state, status: 200, version, hash, verified: true };
}
