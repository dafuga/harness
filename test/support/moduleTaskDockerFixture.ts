import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { trackerNodeRuntime } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeRuntime';
import {
	managedFixtureBindings,
	managedForegroundConfig,
	managedTrackerItemRequest
} from './trackerManagedProcessFixture';
import { onIdleHost } from './trackerHostResourceFixture';
import { randomUUID } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect } from '../verificationExpect';
import { moduleTaskFixture } from './moduleTaskFixture';
import { runCommand, runHarness } from './cli';
import { createTempDirectory } from './temporary';

const fixtureSource = `#!/usr/bin/env bun
import {writeFileSync} from 'node:fs';
const prompt = await Bun.stdin.text();
const model = process.argv[process.argv.indexOf('--model')+1];
if (process.platform !== 'linux' || process.cwd() !== '/workspace') process.exit(17);
if (prompt.includes('Synthetic failure.')) process.exit(37);
if (!prompt.includes('Checkpoint file: .cache/harness/') || !model) process.exit(18);
if (process.env.ANTHROPIC_API_KEY || process.env.HARNESS_RESOURCE_LEASE) process.exit(19);
writeFileSync('src/orders.ts', 'export const orders = 2;\\n');
console.error('Diagnostic stderr must not pollute the structured result.');
console.log(JSON.stringify({type:'system',subtype:'init',model}));
console.log(JSON.stringify({type:'result',result:'Offline Linux fixture finished ✓'}));
`;

export async function verifyDockerWorker(base: string) {
	await withDockerFixture(base, async (f, env) => {
		await f.feature();
		const added = await f.cli(
			['add', '--input', await f.input({ model: 'claude-haiku-5-5', platform: 'linux' })],
			false
		);
		expect(added.exitCode, added.stderr).toBe(0);
		expect(JSON.parse(added.stdout).task.platform).toBe('linux');
		const result = await runHarness(
			['task', 'worker', '--worker', 'owner', '--once', '--json'],
			f.root,
			false,
			env
		);
		expect(JSON.parse(result.stdout)).toMatchObject({
			status: 'review',
			result: { text: 'Offline Linux fixture finished ✓', changedFiles: ['src/orders.ts'] }
		});
	});
}

export async function verifyDockerOrchestrator(base: string) {
	await withDockerFixture(base, (f, env) =>
		verifyTrackerCompletion(f.root, env.HARNESS_TASK_DOCKER_IMAGE)
	);
}

/** The managed launcher runs the real orchestrator and the post-done verifier in separate guests. */
async function verifyTrackerCompletion(root: string, image: string) {
	const item = 'abc123def4';
	const { config } = managedFixtureBindings(root);
	config.docker.image = image;
	await configureFixtureDocker(root, config.docker);
	const verify = [
		'test -f /.dockerenv',
		'test "$PWD" = /workspace',
		'test ! -e .git',
		'grep -q "orders = 2" src/orders.ts',
		'echo verifier-only > src/orders.ts'
	].join(' && ');
	const settings = managedForegroundConfig(root, config, { platform: 'linux', verify });
	const db = new DatabaseSync(':memory:');
	const lifetime = new AbortController();
	try {
		const runtime = new TrackerNativeRuntimeService(db, onIdleHost(trackerNodeRuntime(settings)));
		runtime.store.appendLocal({
			itemId: item,
			fields: {
				title: 'Verify the exported Docker edit',
				kind: 'task',
				status: 'open',
				project: 'Harness',
				model: 'claude-haiku-5-5'
			}
		});
		expect((await managedTrackerItemRequest(runtime, item, 'launch')).ok).toBe(true);
		await runtime.scheduler!.tick(lifetime.signal);
		const row = db.prepare('SELECT state,session_id FROM runs').get();
		expect(row?.state).toBe('running');
		const worktree = join(config.stateDirectory, String(row?.session_id), 'worktree');
		const attemptFile = join(worktree, 'src/orders.ts');
		const reports = join(worktree, '.cache/harness/orchestration', item);
		const [report] = (await readdir(reports)).filter((name) => name.endsWith('.json'));
		expect(JSON.parse(await readFile(join(reports, report), 'utf8'))).toMatchObject({
			status: 'succeeded',
			sessions: [{ status: 'succeeded' }]
		});
		expect(await readFile(attemptFile, 'utf8')).toContain('orders = 2');
		expect((await managedTrackerItemRequest(runtime, item, 'done')).ok).toBe(true);
		await vi.waitFor(
			async () => {
				await runtime.scheduler!.tick(lifetime.signal);
				expect(db.prepare('SELECT outcome FROM runs WHERE id=1').get()?.outcome).toBe('done');
			},
			{ timeout: 30_000, interval: 100 }
		);
		expect(await readFile(attemptFile, 'utf8')).toContain('orders = 2');
	} finally {
		lifetime.abort();
		db.close();
	}
}

/** Give the disposable host profile its own context pointing at the fixture's local engine. */
async function configureFixtureDocker(root: string, docker: { profile: string; harness: string }) {
	const cli = fileURLToPath(new URL('../../src/cli/index.ts', import.meta.url));
	const bun = (await runCommand(['which', 'bun'], root)).stdout.trim();
	await writeFile(docker.harness, `#!${bun}\nawait import(${JSON.stringify(cli)});\n`);
	const endpoint = await runCommand(
		['docker', 'context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'],
		root
	);
	const host = endpoint.stdout.trim();
	expect(host).toMatch(/^unix:\/\//);
	const context = ['docker', '--config', join(docker.profile, '.docker'), 'context'];
	await runCommand([...context, 'create', 'fixture', '--docker', 'host=' + host], root);
	await runCommand([...context, 'use', 'fixture'], root);
}

export async function verifyDockerProcess(base: string) {
	const root = await createTempDirectory('harness-docker-process-');
	try {
		const image = await runCommand(['docker', 'image', 'inspect', '--format={{.Id}}', base], root);
		const file = fileURLToPath(new URL('./managedProviderProcessFixture.ts', import.meta.url));
		const result = await runCommand(['bun', file, root], root, true, {
			HARNESS_TASK_DOCKER_IMAGE: image.stdout.trim(),
			HARNESS_RESOURCES_HOME: join(root, 'host-resource-state'),
			HARNESS_RESOURCE_LEASE: ''
		});
		expect(JSON.parse(result.stdout)).toEqual({
			exit: { code: 37, stdout: 'Prompt ✓\n[literal $(exit 91); * "]' },
			interrupted: 'interrupted',
			removed: true,
			recovered: true,
			legacyRecovered: true,
			liveBystanderPreserved: true,
			liveBystanderRemovedOnExit: true,
			cachedImagePreserved: true
		});
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}

async function withDockerFixture(
	base: string,
	check: (
		fixture: Awaited<ReturnType<typeof moduleTaskFixture>>,
		env: Record<string, string>
	) => Promise<void>
) {
	if (!/^[\w./:-]+$/.test(base))
		throw new Error('Expected a local Docker fixture base image name.');
	const fixture = await moduleTaskFixture();
	const image = `harness-managed-provider-test:${randomUUID()}`;
	try {
		await runCommand(['docker', 'image', 'inspect', '--format={{.Id}}', base], fixture.root);
		await writeFile(join(fixture.root, 'claude-fixture'), fixtureSource, { mode: 0o755 });
		await writeFile(
			join(fixture.root, 'Dockerfile'),
			`FROM ${base}\nCOPY claude-fixture /usr/local/bin/claude\n`
		);
		await writeFile(join(fixture.root, '.dockerignore'), '*\n!Dockerfile\n!claude-fixture\n');
		await runCommand(
			['docker', 'build', '--network=none', '--pull=false', '-t', image, '.'],
			fixture.root
		);
		const id = await runCommand(
			['docker', 'image', 'inspect', '--format={{.Id}}', image],
			fixture.root
		);
		await check(fixture, {
			HARNESS_TASK_DOCKER_IMAGE: id.stdout.trim(),
			ANTHROPIC_API_KEY: 'synthetic-leak-canary'
		});
	} finally {
		await runCommand(['docker', 'image', 'rm', image], fixture.root, false);
		await fixture.dispose();
	}
}
