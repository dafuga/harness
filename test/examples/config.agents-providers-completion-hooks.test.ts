import { test } from 'vitest';
import { completionHooksConfig } from '../../src/configs/agents-providers/completionHooksConfig';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

test('Declare the completion hooks and their scopes.', () => {
	expect(completionHooksConfig.file).toBe('harness.completion.json');
	expect(completionHooksConfig.simplify).toBe('simplify-contract');
	expect(completionHooksConfig.reduce).toBe('reduce-module-bytes');
	expect(completionHooksConfig.security).toBe('security-review');
	expect(
		completionHooksConfig.checks.map(({ name, scope, required, enabled }) => ({
			name,
			scope,
			required,
			enabled
		}))
	).toEqual([
		{ name: 'simplify-contract', scope: 'orchestrator', required: true, enabled: true },
		{ name: 'reduce-module-bytes', scope: 'module', required: true, enabled: true },
		{ name: 'security-review', scope: 'orchestrator', required: false, enabled: false },
		{ name: 'security-review', scope: 'module', required: false, enabled: false }
	]);
	expect(completionHooksConfig.checks.every(({ prompt }) => prompt.trim().length > 0)).toBe(true);
	recordExampleCases(
		{
			unitId: 'config.agents-providers-completion-hooks',
			symbol: 'completionHooksConfig',
			state: 'config-shape',
			evidence: 'examples-cases',
			file: 'config-shape.json'
		},
		[
			{
				name: 'completion hooks config shape and check order',
				input: null,
				output: completionHooksConfig
			}
		]
	);
});
