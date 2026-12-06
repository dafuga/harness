import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { createTempDirectorySync } from './support/temporary';

const vault = 'packages/desktop/ios/App/App/Vault';
const cases = 'test/support/credential-vault/recovery';
const directory = createTempDirectorySync('harness-vault-recovery-');

afterAll(() => rmSync(directory, { recursive: true, force: true }));

function swiftFiles(folder: string): string[] {
	return readdirSync(folder)
		.filter((file) => file.endsWith('.swift'))
		.map((file) => join(folder, file));
}

test.skipIf(process.platform !== 'darwin')(
	'Harness iOS seals and opens offline recovery-key backups and preserves pre-update VaultContents',
	() => {
		const binary = join(directory, 'credential-vault-recovery');
		execFileSync(
			'xcrun',
			[
				'swiftc',
				...swiftFiles(`${vault}/Core`),
				'packages/desktop/ios/App/App/Remote/RemoteCoding.swift',
				...swiftFiles(cases),
				'-o',
				binary
			],
			{ timeout: 80_000 }
		);
		let failed = '';
		try {
			execFileSync(binary, { stdio: 'pipe' });
		} catch (error) {
			failed = String((error as { stderr?: Buffer }).stderr ?? error);
		}
		expect(failed).toBe('');
	},
	120_000
);
