import { expect, test } from 'vitest';
import { scopes } from './verification-scopes';
import { scopeNameDrift } from './support/scopeNameDrift';

test('registered verification scopes name exactly the tests their files declare', () => {
	const drift = scopeNameDrift(scopes);
	expect(drift.gaps).toEqual([]);
	expect(drift.compared).toBeGreaterThan(0);
});
