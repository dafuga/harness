import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';

const app = 'packages/desktop/ios/App/App';
const core = `${app}/Vault/Core`;
const fixture = `${app}/Vault/Model/VaultInviteFixture.swift`;
const directory = mkdtempSync(join(tmpdir(), 'harness-vault-handoff-'));
const coreSources = () =>
	readdirSync(core)
		.filter((file) => file.endsWith('.swift'))
		.map((file) => join(core, file));

afterAll(() => rmSync(directory, { recursive: true, force: true }));

test.skipIf(process.platform !== 'darwin')(
	'Harness iOS takes the invite file once, only for a built-in broker, and removes it on every path',
	() => {
		const binary = join(directory, 'pairing-handoff');
		execFileSync(
			'xcrun',
			[
				'swiftc',
				'packages/desktop/ios/App/App/Remote/RemoteCoding.swift',
				...coreSources(),
				'test/support/credential-vault/pairing-handoff/main.swift',
				'-o',
				binary
			],
			{ timeout: 60_000 }
		);
		expect(execFileSync(binary, { encoding: 'utf8' })).toBe('');
	},
	90_000
);

test('Harness iOS has no launch-variable handover channel', () => {
	const sources = readdirSync(app, { recursive: true, encoding: 'utf8' }).filter((file) =>
		file.endsWith('.swift')
	);
	const offending = sources.filter((file) =>
		/HARNESS_VAULT_PAIR_OFFER|PairingHandoff/.test(readFileSync(join(app, file), 'utf8'))
	);
	expect(offending).toEqual([]);
});

test.skipIf(process.platform !== 'darwin')(
	'the synthetic invite fixture is compiled only into debug simulator builds',
	() => {
		const marker = '--vault-invite-fixture';
		const build = (name: string, flags: string[]) => {
			const object = join(directory, `${name}.o`);
			execFileSync(
				'xcrun',
				[
					...['-sdk', 'iphonesimulator', 'swiftc', '-target', 'arm64-apple-ios17.0-simulator'],
					...['-wmo', '-parse-as-library', '-emit-object', '-module-name', 'InviteProbe'],
					...flags,
					...coreSources(),
					fixture,
					'-o',
					object
				],
				{ timeout: 90_000 }
			);
			return readFileSync(object).includes(marker);
		};
		expect({ debug: build('debug', ['-D', 'DEBUG']), release: build('release', ['-O']) }).toEqual({
			debug: true,
			release: false
		});
	},
	200_000
);
