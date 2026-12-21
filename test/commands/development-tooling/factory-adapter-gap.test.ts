import { describe, expect, it } from 'vitest';
import { findMissingAdapters } from '../../../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';

const steps = new Map([['pickup-waiting-questions', ['chief_inbox:read']]]);

describe('findMissingAdapters', () => {
	it('checks Harness CLI factories for unwired outside actions', () => {
		expect(findMissingAdapters('harness', steps)).toEqual({
			stepId: 'pickup-waiting-questions',
			missing: ['chief_inbox:read']
		});
	});

	it('leaves Harness Hub app factories to their own host adapters', () => {
		expect(findMissingAdapters('harness-hub', steps)).toBeUndefined();
		expect(findMissingAdapters('hub', steps)).toBeUndefined();
	});
});
