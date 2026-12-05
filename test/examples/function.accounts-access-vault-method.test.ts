import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { vaultMethod, vaultMethodOrder } from '../../src/utils/accounts-access/vaultMethod';

function makeRecipe() {
	return {
		actions: [{ id: 'read-usage' }, { id: 'read-roster' }, { id: 'orphan' }],
		methods: [
			{ kind: 'browser', actions: ['read-usage', 'read-roster'] },
			{ kind: 'oauth-device', actions: ['read-usage'] },
			{ kind: 'api-token', actions: ['read-usage'] }
		]
	};
}

test('order keeps the fixed preference order', () => {
	expect(vaultMethodOrder).toEqual(['api-token', 'oauth-device', 'browser']);
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-method',
			symbol: 'vaultMethod',
			state: 'order',
			evidence: 'examples-cases',
			file: 'order.json'
		},
		[
			{
				name: 'fixed preference order',
				input: { recipe: makeRecipe() },
				output: vaultMethodOrder
			}
		]
	);
});

test('selects-preferred selects the API token regardless of declaration order', () => {
	const recipe = makeRecipe();
	const readiness = { 'api-token': true, 'oauth-device': true, browser: true } as const;
	const selected = vaultMethod(recipe as never, 'read-usage', readiness);
	expect(selected).toEqual({ status: 'selected', method: recipe.methods[2] });

	const withoutToken = { ...recipe, methods: recipe.methods.filter((m) => m.kind !== 'api-token') };
	const fallback = vaultMethod(withoutToken as never, 'read-usage', readiness);
	expect(fallback).toEqual({ status: 'selected', method: recipe.methods[1] });

	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-method',
			symbol: 'vaultMethod',
			state: 'selects-preferred',
			evidence: 'examples-cases',
			file: 'selects-preferred.json'
		},
		[
			{
				name: 'api-token wins when every method is ready',
				input: { action: 'read-usage', readiness },
				output: selected
			},
			{
				name: 'oauth-device wins without an api-token entry',
				input: { action: 'read-usage', readiness },
				output: fallback
			}
		]
	);
});

test('blocked-with-reason blocks on a not-ready preferred method without browser fallback', () => {
	const readiness = { 'api-token': 'No usage token is enrolled.', browser: true } as const;
	const choice = vaultMethod(makeRecipe() as never, 'read-usage', readiness);
	expect(choice).toEqual({
		status: 'blocked',
		kind: 'api-token',
		reason: 'No usage token is enrolled.'
	});

	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-method',
			symbol: 'vaultMethod',
			state: 'blocked-with-reason',
			evidence: 'examples-cases',
			file: 'blocked-with-reason.json'
		},
		[
			{
				name: 'not-ready api-token blocks with its reason',
				input: { action: 'read-usage', readiness },
				output: choice
			}
		]
	);
});

test('blocked-default-reason gives a missing readiness entry a default reason', () => {
	const readiness = { browser: true } as const;
	const choice = vaultMethod(makeRecipe() as never, 'read-usage', readiness);
	expect(choice).toEqual({
		status: 'blocked',
		kind: 'api-token',
		reason: 'The api-token method is not ready.'
	});

	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-method',
			symbol: 'vaultMethod',
			state: 'blocked-default-reason',
			evidence: 'examples-cases',
			file: 'blocked-default-reason.json'
		},
		[
			{
				name: 'missing api-token entry gets the default reason',
				input: { action: 'read-usage', readiness },
				output: choice
			}
		]
	);
});

test('skips-non-covering skips methods that do not cover the action', () => {
	const readiness = { browser: true } as const;
	const recipe = makeRecipe();
	const choice = vaultMethod(recipe as never, 'read-roster', readiness);
	expect(choice).toEqual({ status: 'selected', method: recipe.methods[0] });

	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-method',
			symbol: 'vaultMethod',
			state: 'skips-non-covering',
			evidence: 'examples-cases',
			file: 'skips-non-covering.json'
		},
		[
			{
				name: 'only the browser method covers read-roster',
				input: { action: 'read-roster', readiness },
				output: choice
			}
		]
	);
});

test('undeclared-action rejects an action the recipe does not declare', () => {
	const readiness = { browser: true } as const;
	const choice = vaultMethod(makeRecipe() as never, 'delete-org', readiness);
	expect(choice).toEqual({
		status: 'unsupported',
		reason: 'The recipe declares no action delete-org.'
	});

	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-method',
			symbol: 'vaultMethod',
			state: 'undeclared-action',
			evidence: 'examples-cases',
			file: 'undeclared-action.json'
		},
		[
			{
				name: 'undeclared action is unsupported',
				input: { action: 'delete-org', readiness },
				output: choice
			}
		]
	);
});

test('uncovered-action rejects a declared action that no method covers', () => {
	const readiness = { 'api-token': true, 'oauth-device': true, browser: true } as const;
	const choice = vaultMethod(makeRecipe() as never, 'orphan', readiness);
	expect(choice).toEqual({
		status: 'unsupported',
		reason: 'No method of the recipe covers orphan.'
	});

	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-method',
			symbol: 'vaultMethod',
			state: 'uncovered-action',
			evidence: 'examples-cases',
			file: 'uncovered-action.json'
		},
		[
			{
				name: 'declared action with no method is unsupported',
				input: { action: 'orphan', readiness },
				output: choice
			}
		]
	);
});
