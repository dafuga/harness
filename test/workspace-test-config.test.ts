import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { runVitestWorkspace as run } from './workspace-test-config.fixture';

/**
 * Run Vitest from the root and a workspace that inherits its config. Each run must find only
 * its own tests and resolve setup paths from the directory where it runs.
 */
const repository = resolve(import.meta.dirname, '..');
const roots: string[] = [];
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));
function project(config?: string): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), 'harness-workspace-config-')));
	roots.push(root);
	for (const file of [
		'vitest.config.ts',
		'src/utils/execution-runtimes/resourceWorkers.ts',
		'src/utils/execution-runtimes/resourceWorkers.types.ts',
		'src/core/execution-runtimes/InvalidTestWorkerCeilingError.ts',
		'test/svelteKitConfigs.ts',
		'test/setup.ts'
	]) {
		mkdirSync(join(root, file, '..'), { recursive: true });
		copyFileSync(join(repository, file), join(root, file));
	}
	symlinkSync(join(repository, 'node_modules'), join(root, 'node_modules'));
	mkdirSync(join(root, 'test/support'), { recursive: true });
	symlinkSync(
		join(repository, 'test/support/gameWorkload.ts'),
		join(root, 'test/support/gameWorkload.ts')
	);
	samples(root, 'root', '');
	const disposable = join(root, '.cache', 'generated-game', 'node_modules', 'dependency');
	mkdirSync(join(disposable, 'test'), { recursive: true });
	samples(disposable, 'dependency', '');
	const nested = join(root, 'packages', 'nested');
	mkdirSync(join(nested, 'test'), { recursive: true });
	writeFileSync(join(nested, 'package.json'), '{ "name": "nested", "private": true }\n');
	writeFileSync(
		join(nested, 'test/setup.ts'),
		'(globalThis as { ownSetup?: boolean }).ownSetup = true;\n'
	);
	const ownSetup = 'expect((globalThis as { ownSetup?: boolean }).ownSetup).toBe(true);';
	samples(nested, 'nested', config ? '' : ownSetup);
	if (config) {
		copyFileSync(
			join(repository, 'packages', config, 'vitest.config.ts'),
			join(nested, 'vitest.config.ts')
		);
	}
	return root;
}

/** Several real files reveal the runner's worker fan-out; one file cannot. */
function samples(root: string, name: string, assertion: string): void {
	for (let index = 0; index < 3; index++) {
		writeFileSync(
			join(root, `test/${name}-${index}.test.ts`),
			`import { appendFileSync } from 'node:fs';
import { expect, test } from 'vitest';
test('${name} ${index}', async () => {
	${assertion}
	expect(process.env.HARNESS_RESOURCE_CPUS).toBe('1');
	const id = process.pid + ':${index}';
	appendFileSync('workers.log', 'start ' + id + '\\n');
	await new Promise((resolve) => setTimeout(resolve, 100));
	appendFileSync('workers.log', 'end ' + id + '\\n');
});\n`
		);
	}
}

const files = (prefix: string, name: string) =>
	Array.from({ length: 3 }, (_, index) => [`${prefix}test/${name}-${index}.test.ts`, 'passed']);

test('a workspace without a config of its own runs its tests with the root config and its own setup', () => {
	const root = project();
	const nested = run(root, join(root, 'packages', 'nested'));
	expect(nested.output).not.toMatch(/ERR_MODULE_NOT_FOUND|ERR_LOAD_URL|No test files found/);
	expect([nested.timedOut, nested.status, nested.files, nested.workers]).toEqual([
		false,
		0,
		files('packages/nested/', 'nested'),
		1
	]);
}, 60_000);

test('the root runs its own tests and still leaves the workspaces to theirs', () => {
	const root = project();
	const top = run(root, root);
	expect([top.timedOut, top.status, top.files, top.workers]).toEqual([
		false,
		0,
		files('', 'root'),
		1
	]);
}, 60_000);

test.each(['collaboration', 'remote', 'relay', 'game'])(
	'%s keeps its own configuration within one worker',
	(config) => {
		const root = project(config);
		const nested = run(root, join(root, 'packages', 'nested'));
		expect([nested.timedOut, nested.status, nested.files, nested.workers]).toEqual([
			false,
			0,
			files('packages/nested/', 'nested'),
			1
		]);
	},
	60_000
);
const managedWorkspaces = [
	'.',
	...readdirSync(join(repository, 'packages'), { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => `packages/${entry.name}`)
];
function checkScriptAdmission(workspace: string, name: string, command: string) {
	if (!/(^|:)(test|build|check|lint|format)(:|$)/.test(name)) return;
	const delegation = /^bun run [\w:-]+$/.test(command);
	const sharedCheck =
		workspace === '.' &&
		((name === 'check' && command === 'bun src/cli/index.ts test units') ||
			(name.startsWith('check:') && command === 'bun scripts/shared-checks.ts'));
	const wrapper = /^bun scripts\/with-resources\.ts (coding|agent-test|environment) -- /.test(
		command
	);
	expect(
		command.includes(' resources run ') || delegation || wrapper || sharedCheck,
		`${workspace}: ${name}`
	).toBe(true);
	if (command.includes(' -- sh -c '))
		expect(command, `${workspace}: ${name} arguments`).toMatch(/ "\$@"' --$/);
}

test.each(managedWorkspaces)(
	'%s routes standalone verification and build scripts through admission',
	(workspace) => {
		const { scripts } = JSON.parse(
			readFileSync(join(repository, workspace, 'package.json'), 'utf8')
		) as { scripts?: Record<string, string> };
		for (const [name, command] of Object.entries(scripts ?? {})) {
			checkScriptAdmission(workspace, name, command);
		}
	}
);
