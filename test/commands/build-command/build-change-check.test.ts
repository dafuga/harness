import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createTempDirectory } from '../../support/temporary';
import { changeCheck } from '../../../src/commands/development-tooling/build-command/change-check/changeCheckEntry';
import { mockTaskRunner } from '../../../src/commands/development-tooling/build-command/mockTaskRunner';
import type { ChangeVerdict } from '../../../src/commands/development-tooling/build-command/buildChange.types';

const pill = 'packages/hub/src/components/shared-primitives/Pill.svelte';
const tests = 'packages/hub/test/components/shared-primitives/';
const [own, row, card, added] = ['pill', 'list-row', 'agents-card', 'pill.change'].map(
	(name) => `${tests}${name}.test.ts`
);
const source = (props: string) =>
	`<script lang="ts">\n\tlet { ${props} }: { label: string; count?: number } = $props();\n</script>\n<span>{label}</span>\n`;

let repo: string;
let base: string;
const git = (...args: string[]) =>
	execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
const write = (path: string, content: string) => {
	mkdirSync(dirname(join(repo, path)), { recursive: true });
	writeFileSync(join(repo, path), content);
};

beforeEach(async () => {
	repo = await createTempDirectory('harness-change-check-');
	git('init', '-q');
	git('config', 'user.name', 'Test');
	git('config', 'user.email', 'test@example.invalid');
	write(pill, source('label'));
	for (const file of [own, row, card]) write(file, `// ${file}\n`);
	git('add', '.');
	git('commit', '-q', '-m', 'chore: the page as built');
	base = git('rev-parse', 'HEAD');
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

/** Run the check with a runner that fails any command naming one of `failing`. */
async function check(failing: string[] = [], extra: string[] = []) {
	const commands: string[] = [];
	const report = join(repo, 'out/Pill.change.json');
	const flags = ['--base', base, '--target', pill, '--added', added, '--existing', own];
	const argv = [...flags, '--users', `${row},${card}`, '--report', report, '--shared', ...extra];
	const code = await changeCheck(argv, repo, (command) => {
		commands.push(command.join(' '));
		return !failing.some((name) => command.some((arg) => arg.includes(name)));
	});
	const verdict = JSON.parse(readFileSync(report, 'utf8')) as ChangeVerdict;
	return { code, commands, verdict };
}

describe('the check of an edit task', () => {
	test('passes an additive edit: every existing, user and new test ran, one run per group', async () => {
		write(pill, source('label, count = 0'));
		write(added, '// new assertions\n');
		const { code, commands, verdict } = await check();
		expect(code).toBe(0);
		expect(verdict.cause).toBeUndefined();
		expect(verdict.ran.map((ran) => `${ran.group} ${ran.file} ${ran.result}`)).toEqual([
			`existing ${own} pass`,
			`users ${row} pass`,
			`users ${card} pass`,
			`added ${added} pass`
		]);
		// Tests of one workspace run through its entrypoint, the two users in one command.
		expect(commands[1]).toBe(
			'bun run --cwd packages/hub test:unit test/components/shared-primitives/list-row.test.ts test/components/shared-primitives/agents-card.test.ts'
		);
		expect(commands).toHaveLength(3);
	});

	test('refuses a renamed prop of a shared part as compat before running any test', async () => {
		write(pill, source('text').replace('{label}', '{text}'));
		const { code, commands, verdict } = await check();
		expect(code).toBe(1);
		expect(verdict).toMatchObject({ cause: 'compat', ran: [] });
		expect(verdict.detail).toContain('prop "label" was removed or renamed');
		expect(commands).toEqual([]);
	});

	test('names the user whose test fails after the edit, with cause compat', async () => {
		write(pill, source('label, count = 0'));
		const { code, verdict } = await check(['agents-card']);
		expect(code).toBe(1);
		expect(verdict.cause).toBe('compat');
		expect(verdict.detail).toBe(`${card} failed after the edit`);
		expect(verdict.ran.filter((ran) => ran.result === 'fail').map((ran) => ran.file)).toEqual([
			card
		]);
	});

	test('fails an edit that altered an existing test, although every test would pass', async () => {
		write(row, '// loosened\n');
		const { code, commands, verdict } = await check();
		expect(code).toBe(1);
		expect(verdict).toMatchObject({ cause: 'frozen', ran: [] });
		expect(verdict.detail).toContain(row);
		expect(commands).toEqual([]);
	});

	test('runs the shared tester last and fails on its rows', async () => {
		const then = JSON.stringify(['bun', 'run', 'partTesterCheck.ts', '--part', 'Pill']);
		const { code, commands, verdict } = await check(['partTesterCheck'], ['--then', then]);
		expect(code).toBe(1);
		expect(verdict.cause).toBe('rows');
		expect(commands.at(-1)).toBe('bun run partTesterCheck.ts --part Pill');
	});
});

describe('MOCK build runner in a change build', () => {
	test('writes a scripted edit only in the task whose brief gives that file to edit', async () => {
		const edits = join(repo, 'edits.json');
		writeFileSync(edits, JSON.stringify({ [pill]: source('label, count = 0') }));
		const env = { HARNESS_BUILD_MOCK_RUNNER: '1', HARNESS_BUILD_MOCK_EDITS: edits };
		const input = { cwd: repo, provider: 'claude', model: 'm', intelligence: 'medium' };
		const runner = mockTaskRunner([added], env)!;
		await runner.run({ ...input, prompt: 'Edit this file in place: other.svelte.' } as never);
		expect(readFileSync(join(repo, pill), 'utf8')).toBe(source('label'));
		await runner.run({ ...input, prompt: `Edit this file in place: ${pill}. Keep.` } as never);
		expect(readFileSync(join(repo, pill), 'utf8')).toBe(source('label, count = 0'));
		expect(readFileSync(join(repo, added), 'utf8')).toContain("test('MOCK'");
	});
});
