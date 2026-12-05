import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { vaultMethod, vaultMethodOrder } from '../../src/utils/accounts-access/vaultMethod';

const methods = [
	{ kind: 'browser', actions: ['read-usage', 'read-roster'] },
	{ kind: 'oauth-device', actions: ['read-usage'] },
	{ kind: 'api-token', actions: ['read-usage'] }
];
const recipeActions = [{ id: 'read-usage' }, { id: 'read-roster' }, { id: 'orphan' }];
const recipe = {
	actions: recipeActions,
	methods
} as never;
const recipeWithoutToken = {
	actions: recipeActions,
	methods: methods.filter((entry) => entry.kind !== 'api-token')
} as never;

function recordState(state: string, cases: { name: string; input: unknown; output: unknown }[]) {
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-method',
			symbol: 'vaultMethod',
			state,
			evidence: 'examples-cases',
			file: state + '.json'
		},
		cases
	);
}

test('order: the preference order is fixed', () => {
	expect(vaultMethodOrder).toEqual(['api-token', 'oauth-device', 'browser']);
	recordState('order', [
		{ name: 'fixed preference order', input: null, output: [...vaultMethodOrder] }
	]);
});

test('selects-preferred: the API token wins regardless of declaration order', () => {
	const readiness = { 'api-token': true, 'oauth-device': true, browser: true } as const;
	const selected = vaultMethod(recipe, 'read-usage', { ...readiness });
	expect(selected).toEqual({ status: 'selected', method: methods[2] });
	const fallback = vaultMethod(recipeWithoutToken, 'read-usage', { ...readiness });
	expect(fallback).toEqual({ status: 'selected', method: methods[1] });
	recordState('selects-preferred', [
		{ name: 'api-token selected when ready', input: readiness, output: selected },
		{ name: 'oauth-device selected without api-token entry', input: readiness, output: fallback }
	]);
});

test('blocked-with-reason: a not-ready preferred method blocks without browser fallback', () => {
	const readiness = { 'api-token': 'No usage token is enrolled.', browser: true } as const;
	const choice = vaultMethod(recipe, 'read-usage', { ...readiness });
	expect(choice).toEqual({
		status: 'blocked',
		kind: 'api-token',
		reason: 'No usage token is enrolled.'
	});
	recordState('blocked-with-reason', [
		{ name: 'blocked with the readiness reason', input: readiness, output: choice }
	]);
});

test('blocked-default-reason: a missing readiness entry gets a default reason', () => {
	const readiness = { browser: true } as const;
	const choice = vaultMethod(recipe, 'read-usage', { ...readiness });
	expect(choice).toEqual({
		status: 'blocked',
		kind: 'api-token',
		reason: 'The api-token method is not ready.'
	});
	recordState('blocked-default-reason', [
		{ name: 'blocked with the default reason', input: readiness, output: choice }
	]);
});

test('skips-non-covering: methods not covering the action are skipped', () => {
	const readiness = { browser: true } as const;
	const choice = vaultMethod(recipe, 'read-roster', { ...readiness });
	expect(choice).toEqual({ status: 'selected', method: methods[0] });
	recordState('skips-non-covering', [
		{ name: 'browser selected for read-roster', input: readiness, output: choice }
	]);
});

test('undeclared-action: an undeclared action is unsupported', () => {
	const readiness = { browser: true } as const;
	const choice = vaultMethod(recipe, 'delete-org', { ...readiness });
	expect(choice).toEqual({
		status: 'unsupported',
		reason: 'The recipe declares no action delete-org.'
	});
	recordState('undeclared-action', [
		{ name: 'undeclared action unsupported', input: readiness, output: choice }
	]);
});

test('uncovered-action: a declared action with no method is unsupported', () => {
	const readiness = { 'api-token': true, 'oauth-device': true, browser: true } as const;
	const choice = vaultMethod(recipe, 'orphan', { ...readiness });
	expect(choice).toEqual({
		status: 'unsupported',
		reason: 'No method of the recipe covers orphan.'
	});
	recordState('uncovered-action', [
		{ name: 'declared action without a method unsupported', input: readiness, output: choice }
	]);
});
