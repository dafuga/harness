import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { createTempDirectorySync } from './support/temporary';

const core = 'packages/desktop/ios/App/App/Vault/Core';
const directory = createTempDirectorySync('harness-vault-decision-key-');

afterAll(() => rmSync(directory, { recursive: true, force: true }));

test.skipIf(process.platform !== 'darwin')(
	'Harness iOS never locks itself out while moving a broker to the Face ID key',
	() => {
		const binary = join(directory, 'decision-key-route');
		const sources = readdirSync(core).filter((file) => file.endsWith('.swift'));
		execFileSync(
			'xcrun',
			[
				'swiftc',
				...sources.map((file) => join(core, file)),
				// Phone sign-in in Core encodes its keys through the shared remote coder.
				'packages/desktop/ios/App/App/Remote/RemoteCoding.swift',
				'test/support/credential-vault/decision-key-route/main.swift',
				'-o',
				binary
			],
			{ timeout: 60_000 }
		);
		const run = spawnSync(binary, [], { encoding: 'utf8', timeout: 30_000 });
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
	},
	90_000
);
