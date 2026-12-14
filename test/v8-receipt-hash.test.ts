import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { collectReceiptPathsUnder, parseVerifiedReceipt } from '../src/commands/development-tooling/factory-command/v7PreviewReceipt';

const ROOT = resolve(import.meta.dirname, '..');

describe('parseVerifiedReceipt (last landed round + TestFactory codeSha256 match)', () => {
	test('selects the last verified round matching TestFactory codeSha256 on real receipts', () => {
		const cases: Array<[string, string, string]> = [
			['Reminders', 'output/ember/opus/builds/013219/Reminders/run-receipt.json', '1108e858af'],
			['Reminders', 'output/ember/opus/builds/011430/Reminders/run-receipt.json', '60af2aec12'],
			['Projects', 'output/ember/opus/builds/011431/_fallback_hydrogen/Projects/run-receipt.json', 'f5284f4b48'],
			['Scheduled', 'output/ember/opus/builds/011431/_fallback_hydrogen/Scheduled/run-receipt.json', '6f59b45ab0'],
			['Agents', 'output/ember/opus/builds/013210/Agents/run-receipt.json', '84ac5901f9'],
			['Vault', 'output/ember/opus/builds/013211/Vault/run-receipt.json', '98f1700619'],
			['Tasks', 'output/ember/opus/builds/013933/Tasks/run-receipt.json', '4b43c36414']
		];
		for (const [page, rel, prefix] of cases) {
			const full = join(ROOT, rel);
			if (!existsSync(full)) continue;
			const parsed = parseVerifiedReceipt(page, full, 'test', true);
			expect(parsed, `${page} (${rel})`).not.toBeNull();
			expect(parsed!.codeSha256.startsWith(prefix), `${page}: got ${parsed!.codeSha256}`).toBe(true);
		}
	});

	test('throws when TestFactory codeSha256 does not match any module-tests:invoke bundle', () => {
		const dir = mkdtempSync(join(tmpdir(), 'v8-receipt-'));
		try {
			const tfDir = join(dir, 'sub-factories/TestFactory/live');
			mkdirSync(tfDir, { recursive: true });
			writeFileSync(
				join(tfDir, 'run-receipt.json'),
				JSON.stringify({ status: 'passed', outputs: { codeSha256: 'f'.repeat(64) } }),
				'utf8'
			);
			const rp = join(dir, 'run-receipt.json');
			writeFileSync(
				rp,
				JSON.stringify({
					status: 'passed',
					actions: [
						{
							action: 'module-tests:invoke',
							request: { part: JSON.stringify({ files: [{ path: 'src/A.svelte', content: '<div />' }] }) }
						}
					]
				}),
				'utf8'
			);
			expect(() => parseVerifiedReceipt('Projects', rp, 'test', true)).toThrow(
				/no module-tests:invoke bundle matches passed TestFactory codeSha256=ffffffffffff/
			);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test('resolves nested resume-* passed receipts inheriting parent bundle and TestFactory proof', () => {
		const cases: Array<[string, string, string]> = [
			['Vault', 'output/ember/opus/builds/025618/Vault', '6d892fe4e3'],
			['ChiefOfStaffWidget', 'output/ember/opus/builds/030004/ChiefOfStaffWidget', '43df97aee9']
		];
		for (const [page, relDir, prefix] of cases) {
			const fullDir = join(ROOT, relDir);
			if (!existsSync(fullDir)) continue;
			const paths = collectReceiptPathsUnder(fullDir);
			const passed = paths
				.map((p) => {
					try {
						return parseVerifiedReceipt(page, p, 'test', true);
					} catch {
						return null;
					}
				})
				.filter((r): r is NonNullable<typeof r> => Boolean(r));
			const match = passed.find((r) => r.codeSha256.startsWith(prefix));
			expect(match, `${page} (${relDir}) should resolve nested passed receipt ${prefix}`).toBeDefined();
			expect(match!.fullPassed).toBe(true);
		}
	});
});
