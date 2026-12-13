import { expect, test } from 'vitest';
import { verifiedClearance } from '../src/commands/development-tooling/factory-command/factoryUiClearance';

test('only the proven Vault clearance slot can supply a uniform capture', () => {
	const row = {
		part: 'vault-chief',
		target: 'packages/hub/src/components/projects-sessions/VaultChief.svelte'
	};
	const fixture = {
		designBindingSha256: 'e004835fdff63f3e6c830f87c006806f2c89dc63be149338e7c48f5e5bb849bf',
		visualFixtureSha256: 'd89d8d549f344e5bb3d487f30acf75fbe079dd9f714b9a6861c81fbc8f57dd1f'
	};
	const proof = { ...row, ok: true, passed: true };
	const input = {
		'part-tester-results': [proof],
		'visual fixture': fixture,
		'approved design': {
			item: '8ag3qc',
			planSha256: '4236cdbc7f1327aee91a57f163f9a90fba5f5c74f0ec8c0ae02850b503f5bd97'
		}
	};
	expect(verifiedClearance(row, input)).toBe(true);
	for (const change of [
		{ 'visual fixture': undefined },
		{ 'visual fixture': { ...fixture, visualFixtureSha256: 'bad' } },
		{ 'approved design': { item: '8ag3qc', planSha256: 'bad' } },
		{ 'part-tester-results': [] },
		{ 'part-tester-results': [proof, proof] },
		{ 'part-tester-results': [{ ...proof, passed: false }] },
		{ 'part-tester-results': [{ ...proof, target: 'other' }] }
	])
		expect(verifiedClearance(row, { ...input, ...change })).toBe(false);
	expect(verifiedClearance({ ...row, target: 'other' }, input)).toBe(false);
	expect(verifiedClearance({ ...row, part: 'vault-requests' }, input)).toBe(false);
});
