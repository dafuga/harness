import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';

const vault = 'packages/desktop/ios/App/App/Vault';
const cases = 'test/support/credential-vault/move';
const directory = mkdtempSync(join(tmpdir(), 'harness-vault-move-'));

afterAll(() => rmSync(directory, { recursive: true, force: true }));

function swiftFiles(folder: string): string[] {
	return readdirSync(folder)
		.filter((file) => file.endsWith('.swift'))
		.map((file) => join(folder, file));
}

test.skipIf(process.platform !== 'darwin')(
	'Harness iOS plans the move from the standalone Credential Vault app and loads the result with its own types',
	() => {
		const binary = join(directory, 'credential-vault-move');
		execFileSync(
			'xcrun',
			[
				'swiftc',
				...swiftFiles(`${vault}/Core`),
				'packages/desktop/ios/App/App/Remote/RemoteCoding.swift',
				// The Harness Vault's own stored shapes: the plan must decode with them.
				`${vault}/Model/BrokerConfiguration.swift`,
				`${vault}/Model/Keychain.swift`,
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
