import type { NodeCase, Provider } from '../../../scripts/contract-tester/caseSchema.types';

export const stateMachineSource = `export function transitionOrder(state, event, clock) {
	if (state === 'draft' && event === 'submit') return 'pending';
	if (state === 'pending' && event === 'pay') return 'paid';
	if (state === 'pending' && event === 'tick') {
		return clock && clock.now() >= 5000 ? 'expired' : 'pending';
	}
	if (state === 'paid' && event === 'refund') return 'refunded';
	throw new RangeError('Refused transition: ' + state + ' -> ' + event);
}

export class OrderFlowRunner {
	constructor(billing, clock) {
		this.billing = billing;
		this.clock = clock;
		this.current = 'draft';
		this.receipts = new Map();
		this.timer = undefined;
	}
	state() {
		return this.current;
	}
	async submit(orderId) {
		this.current = transitionOrder(this.current, 'submit', this.clock);
		await this.billing.reserve(orderId);
		this.timer = this.clock.setTimeout(() => {
			if (this.current === 'pending') this.current = 'expired';
		}, 5000);
		return { orderId, state: this.current };
	}
	async pay(orderId, amount) {
		if (this.receipts.has(orderId)) return this.receipts.get(orderId);
		try {
			const receipt = await this.billing.charge(orderId, amount);
			if (this.timer !== undefined) this.clock.clearTimeout(this.timer);
			this.current = 'paid';
			const result = { status: 'paid', receiptId: receipt.id };
			this.receipts.set(orderId, result);
			return result;
		} catch (error) {
			if (error && error.name === 'TimeoutError') {
				return { status: 'timeout', retryable: true };
			}
			return { status: 'declined', reason: error instanceof Error ? error.message : String(error) };
		}
	}
	async refund(orderId) {
		this.current = transitionOrder(this.current, 'refund', this.clock);
		await this.billing.refund(orderId);
		return { orderId, state: this.current };
	}
}
`;

const billingProvider: Provider = {
	id: 'fixture.billing',
	members: {
		reserve: { operation: 'Billing.reserve', async: true },
		charge: { operation: 'Billing.charge', async: true },
		refund: { operation: 'Billing.refund', async: true }
	}
};

export function transitionCases(source: string): NodeCase[] {
	return [
		{
			id: 'allow-submit',
			kind: 'transition',
			target: { source, export: 'transitionOrder' },
			from: 'draft',
			event: 'submit',
			fakes: [],
			providers: [],
			expect: { state: 'pending', allowed: true }
		},
		{
			id: 'timer-expire',
			kind: 'transition',
			target: { source, export: 'transitionOrder' },
			clock: { startMs: 0, advanceMs: 5000 },
			from: 'pending',
			event: 'tick',
			args: [{ value: 'pending' }, { value: 'tick' }, { clock: true }],
			fakes: [],
			providers: [],
			expect: { state: 'expired', allowed: true }
		},
		{
			id: 'refuse-resubmit',
			kind: 'transition',
			target: { source, export: 'transitionOrder' },
			from: 'paid',
			event: 'submit',
			fakes: [],
			providers: [],
			expect: {
				refused: true,
				throws: { class: 'RangeError', message: 'Refused transition: paid -> submit' }
			}
		}
	];
}

export function flowReplayCase(source: string): NodeCase {
	return {
		id: 'submit-pay-refund',
		kind: 'flow-replay',
		target: { source, export: 'OrderFlowRunner', method: 'submit' },
		construct: [{ fake: 'fixture.billing' }, { clock: true }],
		clock: { startMs: 1000 },
		steps: [
			{
				args: [{ value: 'ord-1' }],
				expect: { value: { orderId: 'ord-1', state: 'pending' } }
			},
			{
				target: { source, export: 'OrderFlowRunner', method: 'pay' },
				advanceMs: 1000,
				args: [{ value: 'ord-1' }, { value: 42 }],
				expect: { value: { status: 'paid', receiptId: 'rcpt-1' } }
			},
			{
				target: { source, export: 'OrderFlowRunner', method: 'refund' },
				args: [{ value: 'ord-1' }],
				expect: { value: { orderId: 'ord-1', state: 'refunded' } }
			}
		],
		fakes: [
			{
				provider: 'fixture.billing',
				operation: 'Billing.reserve',
				args: ['ord-1'],
				expect: { value: true }
			},
			{
				provider: 'fixture.billing',
				operation: 'Billing.charge',
				args: ['ord-1', 42],
				expect: { value: { id: 'rcpt-1' } }
			},
			{
				provider: 'fixture.billing',
				operation: 'Billing.refund',
				args: ['ord-1'],
				expect: { value: true }
			}
		],
		expectOrder: [
			{ provider: 'fixture.billing', operation: 'Billing.reserve' },
			{ provider: 'fixture.billing', operation: 'Billing.charge' },
			{ provider: 'fixture.billing', operation: 'Billing.refund' }
		],
		providers: [billingProvider]
	};
}

export function failureCases(source: string): NodeCase[] {
	return [
		{
			id: 'charge-error',
			kind: 'failure',
			fault: 'error',
			target: { source, export: 'OrderFlowRunner', method: 'pay' },
			construct: [{ fake: 'fixture.billing' }, { clock: true }],
			args: [{ value: 'ord-err' }, { value: 19 }],
			fakes: [
				{
					provider: 'fixture.billing',
					operation: 'Billing.charge',
					args: ['ord-err', 19],
					expect: { throws: { class: 'Error', message: 'card declined' } }
				}
			],
			providers: [billingProvider],
			expect: { value: { status: 'declined', reason: 'card declined' } }
		},
		{
			id: 'charge-timeout',
			kind: 'failure',
			fault: 'timeout',
			target: { source, export: 'OrderFlowRunner', method: 'pay' },
			construct: [{ fake: 'fixture.billing' }, { clock: true }],
			clock: { startMs: 0 },
			args: [{ value: 'ord-to' }, { value: 25 }],
			fakes: [
				{
					provider: 'fixture.billing',
					operation: 'Billing.charge',
					args: ['ord-to', 25],
					expect: { timeout: { message: 'gateway timeout', afterMs: 3000 } }
				}
			],
			providers: [billingProvider],
			expect: { value: { status: 'timeout', retryable: true } }
		},
		{
			id: 'charge-duplicate',
			kind: 'failure',
			fault: 'duplicate',
			target: { source, export: 'OrderFlowRunner', method: 'pay' },
			construct: [{ fake: 'fixture.billing' }, { clock: true }],
			args: [{ value: 'ord-dup' }, { value: 50 }],
			repeat: 2,
			fakes: [
				{
					provider: 'fixture.billing',
					operation: 'Billing.charge',
					args: ['ord-dup', 50],
					expect: { value: { id: 'rcpt-dup' } }
				}
			],
			providers: [billingProvider],
			expect: { value: { status: 'paid', receiptId: 'rcpt-dup' } }
		}
	];
}

export const laneMutants = [
	{
		name: 'allow-forbidden-transition',
		targetCase: 'refuse-resubmit',
		fault: 'allows a forbidden transition instead of refusing',
		source: stateMachineSource.replace(
			"throw new RangeError('Refused transition: ' + state + ' -> ' + event);",
			"return 'pending';"
		)
	},
	{
		name: 'ignore-timer-expiry',
		targetCase: 'timer-expire',
		fault: 'ignores fake clock expiry',
		source: stateMachineSource.replace("clock.now() >= 5000 ? 'expired'", "false ? 'expired'")
	},
	{
		name: 'skip-reserve-call',
		targetCase: 'submit-pay-refund',
		fault: 'skips a required provider call during flow replay',
		source: stateMachineSource.replace('await this.billing.reserve(orderId);', '')
	},
	{
		name: 'swallow-timeout-as-declined',
		targetCase: 'charge-timeout',
		fault: 'misclassifies a provider timeout',
		source: stateMachineSource.replace("if (error && error.name === 'TimeoutError')", 'if (false)')
	},
	{
		name: 'double-charge-duplicate',
		targetCase: 'charge-duplicate',
		fault: 'charges the provider twice on duplicate delivery',
		source: stateMachineSource.replace(
			'if (this.receipts.has(orderId)) return this.receipts.get(orderId);',
			''
		)
	}
] as const;
