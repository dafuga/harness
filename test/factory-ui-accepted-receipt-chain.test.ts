import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { resolveAcceptedReceiptCode } from '../src/commands/development-tooling/factory-command/acceptedReceiptChain';

const tmpDirs: string[] = [];
afterAll(() => {
	for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

function sha256(text: string): string {
	return createHash('sha256').update(text).digest('hex');
}

function makeTempBuildTree() {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'accepted-chain-'));
	tmpDirs.push(root);
	const pageRoot = path.join(root, '092725', 'Vault');
	const parentResume = path.join(pageRoot, 'resume-095043');
	const childResume = path.join(pageRoot, 'resume-101056');
	fs.mkdirSync(parentResume, { recursive: true });
	fs.mkdirSync(childResume, { recursive: true });
	return { pageRoot, parentResume, childResume };
}

describe('acceptedReceiptChain: follow resumed-from receipts and verify code hash', () => {
	it('follows resume-101056 (no code) to sibling resume-095043, matches hash, and names the receipt used', () => {
		const { pageRoot, parentResume, childResume } = makeTempBuildTree();
		const oldPart = JSON.stringify({
			files: [{ path: 'packages/reports/src/built/pages/HubVaultPage.svelte', content: '<main>old</main>' }]
		});
		const testedPart = JSON.stringify({
			files: [{ path: 'packages/reports/src/built/pages/HubVaultPage.svelte', content: '<main>tested v2</main>' }]
		});
		const testedSha = sha256(testedPart);

		fs.writeFileSync(
			path.join(pageRoot, 'run-receipt.json'),
			JSON.stringify({
				status: 'passed',
				actions: [{ stepId: 'run-module-unit-tests', request: { part: oldPart } }]
			})
		);
		fs.writeFileSync(
			path.join(parentResume, 'run-receipt.json'),
			JSON.stringify({
				status: 'passed',
				actions: [{ stepId: 'run-module-unit-tests', request: { part: testedPart } }]
			})
		);
		fs.writeFileSync(
			path.join(childResume, 'run-receipt.json'),
			JSON.stringify({
				status: 'passed',
				resumed: {
					fromStep: 'run-test-factory',
					verifiedHashes: { codeSha256: testedSha }
				},
				actions: [{ stepId: 'run-test-factory', action: 'test-factory:invoke', request: { target: 'HubVaultPage' } }]
			})
		);

		const res = resolveAcceptedReceiptCode(childResume, testedSha.slice(0, 10));
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		expect(res.codeSha256).toBe(testedSha);
		expect(res.codeReceiptPath).toBe(path.resolve(path.join(parentResume, 'run-receipt.json')));
		expect(res.files[0]?.content).toBe('<main>tested v2</main>');
	});

	it('stays red (SWEEP_HASH_MISMATCH) when the code hash in the chain differs from the accepted hash', () => {
		const { parentResume, childResume } = makeTempBuildTree();
		const part = JSON.stringify({
			files: [{ path: 'packages/reports/src/built/pages/HubVaultPage.svelte', content: '<main>different</main>' }]
		});
		fs.writeFileSync(
			path.join(parentResume, 'run-receipt.json'),
			JSON.stringify({
				status: 'passed',
				actions: [{ stepId: 'run-module-unit-tests', request: { part } }]
			})
		);
		fs.writeFileSync(
			path.join(childResume, 'run-receipt.json'),
			JSON.stringify({
				status: 'passed',
				resumed: { fromStep: 'run-test-factory' },
				actions: []
			})
		);

		const res = resolveAcceptedReceiptCode(childResume, 'deadbeef00');
		expect(res.ok).toBe(false);
		if (res.ok) return;
		expect(res.code).toBe('SWEEP_HASH_MISMATCH');
	});

	it('stays red (SWEEP_NO_CODE) when no receipt in the chain contains ui-part-code', () => {
		const { parentResume, childResume } = makeTempBuildTree();
		fs.writeFileSync(
			path.join(parentResume, 'run-receipt.json'),
			JSON.stringify({ status: 'passed', actions: [] })
		);
		fs.writeFileSync(
			path.join(childResume, 'run-receipt.json'),
			JSON.stringify({ status: 'passed', resumed: { fromStep: 'run-test-factory' }, actions: [] })
		);

		const res = resolveAcceptedReceiptCode(childResume, '58d4b47741');
		expect(res.ok).toBe(false);
		if (res.ok) return;
		expect(res.code).toBe('SWEEP_NO_CODE');
	});
});
