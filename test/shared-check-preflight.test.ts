import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { fixture, git, submit } from './shared-checks.fixture';

test('a missing pinned Rust toolchain blocks a shared check before setup or tests', async () => {
	const inputs = fixture();
	try {
		const setupMarker = join(inputs.folder, 'setup-started');
		const configPath = join(inputs.repo, 'harness.verify.json');
		const config = JSON.parse(readFileSync(configPath, 'utf8'));
		config.setup = [{ command: `touch '${setupMarker}'` }];
		writeFileSync(configPath, JSON.stringify(config));
		writeFileSync(
			join(inputs.repo, 'rust-toolchain.toml'),
			'[toolchain]\nchannel = "harness-unavailable-fixture"\n'
		);
		git(inputs.repo, 'add', '.');
		git(inputs.repo, 'commit', '-qm', 'Declare a pinned toolchain in the fixture base');
		git(inputs.repo, 'switch', '-qc', 'requires-rust');
		const values = join(inputs.repo, 'src/utils/values.js');
		writeFileSync(values, readFileSync(values, 'utf8').replace('top = 1', 'top = 2'));
		git(inputs.repo, 'commit', '-qam', 'Change a value with an affected test');
		const result = await submit(inputs, git(inputs.repo, 'rev-parse', 'HEAD'), undefined, {
			exact: true
		});
		expect(result.result.status).toBe('blocked');
		expect(result.result.detail).toMatch(/rustup.*(?:cargo|rust-toolchain\.toml)/i);
		expect(result.result.checks).toEqual([]);
		expect(existsSync(setupMarker)).toBe(false);
	} finally {
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 60_000);
