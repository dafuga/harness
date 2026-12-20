export function buildLaneMutants(stateMachineSource: string) {
	return [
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
			source: stateMachineSource.replace(
				"if (error && error.name === 'TimeoutError')",
				'if (false)'
			)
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
}
