import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
	fixtureDockerImage as image,
	type managedFixtureBindings
} from './trackerManagedProcessFixture';
import {
	verifyNativeInvocations,
	verifySecretSafety,
	verifyTrackerCliUpgrade
} from './trackerNativeInvocationAssertions';

export function verifyWorkerInvocations(
	profiles: ReturnType<typeof managedFixtureBindings>['profiles'],
	trackerBinDirectory: string,
	client: { node: string; apiPort: number }
) {
	const read = (profile: string) =>
		readFileSync(join(profile, 'invoked.ndjson'), 'utf8')
			.trim()
			.split('\n')
			.map((line) => JSON.parse(line));
	const docker = read(profiles.docker);
	const native = read(profiles.native);
	const claude = read(profiles.accountHome);
	expect(docker).toHaveLength(1);
	expect(native).toHaveLength(1);
	expect(claude).toHaveLength(1);
	const account = execFileSync('/usr/bin/id', ['-un'], { encoding: 'utf8' }).trim();
	for (const invocation of [docker[0], native[0], claude[0]]) {
		expect(invocation).toMatchObject({ user: account, logname: account });
	}
	verifySecretSafety(profiles, [docker[0].brief, native[0].brief, claude[0].brief]);
	expect(docker[0]).toMatchObject({
		argv: [
			'task',
			'orchestrate',
			'--platform',
			'linux',
			'--tracker',
			'abc123def4',
			'--brief',
			expect.stringContaining('/brief.md'),
			'--model',
			'gpt-6.2-sol',
			'--intelligence',
			'high'
		],
		image,
		secret: false,
		brief: expect.stringContaining('First run tracker done.')
	});
	expect(Buffer.byteLength(docker[0].brief)).toBeLessThan(16_000);
	expect(docker[0].cwd).toMatch(/\/effects\/[a-f0-9]{64}\/worktree$/);
	verifyNativeInvocations(native[0], claude[0], {
		docker: docker[0],
		accountHome: profiles.accountHome,
		client
	});
	verifyTrackerCliUpgrade(trackerBinDirectory, profiles.native);
}
