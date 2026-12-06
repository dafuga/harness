import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';

const core = 'packages/desktop/ios/App/App/Vault/Core';
const directory = mkdtempSync(join(tmpdir(), 'harness-vault-handoff-'));

afterAll(() => rmSync(directory, { recursive: true, force: true }));

test.skipIf(process.platform !== 'darwin')(
	'Harness iOS reads a pairing offer handed over at launch and parses it like a scanned code',
	() => {
		const binary = join(directory, 'pairing-handoff');
		const sources = readdirSync(core).filter((file) => file.endsWith('.swift'));
		execFileSync(
			'xcrun',
			[
				'swiftc',
				...sources.map((file) => join(core, file)),
				'packages/desktop/ios/App/App/Remote/RemoteCoding.swift',
				'test/support/credential-vault/pairing-handoff/main.swift',
				'-o',
				binary
			],
			{ timeout: 60_000 }
		);
		expect(() => execFileSync(binary)).not.toThrow();
	},
	90_000
);
