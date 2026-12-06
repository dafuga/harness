import { spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';

export function managedTrackerTools(root: string) {
	const tools = join(root, 'tools');
	mkdirSync(tools, { mode: 0o700 });
	const previous = join(root, 'previous-harness');
	writeFileSync(
		previous,
		`#!/bin/sh\nprintf '%s\\n' 'command is unavailable in native mode' >&2\nexit 1\n`,
		{ mode: 0o700 }
	);
	symlinkSync(previous, join(tools, 'harness'));
	symlinkSync(resolve('scripts/tracker-shim.sh'), join(tools, 'tracker'));
	return tools;
}

export function verifyTrackerCliUpgrade(tools: string, nativeProfile: string) {
	const { trackerExecutable } = JSON.parse(
		readFileSync(join(nativeProfile, 'invoked.ndjson'), 'utf8').trim()
	);
	const active = join(tools, 'active-harness');
	writeFileSync(
		active,
		`#!/bin/sh\n[ "$1" = tracker ] || exit 2\ncase "$2" in\nalert|host-work) printf '%s\\n' "$2 reached the active CLI";;\n*) exit 2;;\nesac\n`,
		{ mode: 0o700 }
	);
	const staged = join(tools, 'next-harness');
	symlinkSync(active, staged);
	renameSync(staged, join(tools, 'harness'));
	const commands = [
		['alert', 'def123abc4', 'Fixture'],
		['host-work', 'ssh', 'auto', '--', 'true']
	];
	const results = commands.map((args) => {
		const result = spawnSync(join(tools, 'tracker'), args, {
			env: { PATH: '/usr/bin:/bin', HOME: nativeProfile, HARNESS_EXECUTABLE: trackerExecutable },
			encoding: 'utf8'
		});
		return { stderr: result.stderr, stdout: result.stdout, status: result.status };
	});
	expect(results).toEqual([
		{ stderr: '', stdout: 'alert reached the active CLI\n', status: 0 },
		{ stderr: '', stdout: 'host-work reached the active CLI\n', status: 0 }
	]);
}

function expectedEnvironment(client: { node: string; apiPort: number }) {
	const user = spawnSync('/usr/bin/id', ['-un'], { encoding: 'utf8' }).stdout.trim();
	return {
		image: null,
		user,
		logname: user,
		claudeConfigDir: null,
		secret: false,
		client: { node: client.node, apiPort: client.apiPort },
		legacy: '/dev/null/tracker',
		guestAuthFile: null
	};
}

export function verifyNativeInvocations(
	codex: { cwd: string },
	claude: { cwd: string },
	{
		docker,
		accountHome,
		client
	}: { docker: { cwd: string }; accountHome: string; client: { node: string; apiPort: number } }
) {
	const common = expectedEnvironment(client);
	expect(existsSync(join(accountHome, '.claude-warmup-ran'))).toBe(true);
	expect(docker).toMatchObject({
		user: common.user,
		logname: common.logname,
		claudeConfigDir: null
	});
	expect(codex).toMatchObject({
		...common,
		argv: [
			'--dangerously-bypass-approvals-and-sandbox',
			'-m',
			'gpt-6.2-sol',
			'-c',
			'model_reasoning_effort="high"',
			'-c',
			'tool_output_token_limit=2000',
			'-c',
			'model_auto_compact_token_limit=110000',
			'--disable',
			'memories',
			expect.stringContaining('def123abc4')
		]
	});
	expect(claude).toMatchObject({
		...common,
		argv: [
			'--dangerously-skip-permissions',
			'--remote-control',
			'Harness: Fixture',
			'--session-id',
			expect.stringMatching(/^[a-f0-9-]{36}$/),
			'--settings',
			'{"availableModels":["opus","sonnet","haiku"]}',
			'--model',
			'claude-sonnet-4-6',
			'--effort',
			'high',
			expect.stringContaining('def123abc4')
		]
	});
	expect(codex.cwd).not.toBe(docker.cwd);
	expect(claude.cwd).not.toBe(codex.cwd);
}

export function verifySecretSafety(profiles: { native: string; docker: string }, briefs: string[]) {
	const skill = 'skills/secret-safe-computer-use/SKILL.md';
	const install = spawnSync('/bin/bash', ['deploy/vault/install-secret-safe-skill.sh'], {
		env: { PATH: process.env.PATH, HOME: profiles.native }
	});
	expect(install.status).toBe(0);
	const codex = readFileSync(join(profiles.native, '.codex', skill), 'utf8');
	expect(readFileSync(join(profiles.native, '.claude', skill), 'utf8')).toBe(codex);
	const rule = codex.split('---\n')[2].trim();
	for (const brief of briefs) {
		expect(brief.startsWith(rule + '\n\n')).toBe(true);
		expect(brief.split(rule)).toHaveLength(2);
	}
}
