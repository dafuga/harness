import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';

const executionPath = resolve('scripts/shared-checks/checkExecution.ts');
const queuePath = resolve('scripts/shared-checks/checkQueue.ts');
const resourceRepoPath = resolve(
	'src/services/execution-runtimes/resource-queue-service/ResourceQueueRepository.ts'
);

function git(repo: string, ...args: string[]): string {
	return execFileSync('git', args, {
		cwd: repo,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	}).trim();
}

function setupRepo(folder: string) {
	const repo = join(folder, 'repo');
	mkdirSync(join(repo, 'node_modules/@playwright/test'), { recursive: true });
	writeFileSync(join(repo, 'node_modules/@playwright/test/cli.js'), 'process.exit(0);\n');
	writeFileSync(
		join(repo, 'marker.mjs'),
		'if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) process.exit(1);\n'
	);
	git(repo, 'init', '-q', '-b', 'main');
	git(repo, 'config', 'user.name', 'Scheduling Proof');
	git(repo, 'config', 'user.email', 'scheduling-proof@example.invalid');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'Baseline');
	const commit = git(repo, 'rev-parse', 'HEAD');
	const tree = git(repo, 'rev-parse', `${commit}^{tree}`);
	return { repo, commit, tree };
}

function executionScript(
	repo: string,
	commit: string,
	tree: string,
	options: {
		platform: typeof process.platform;
		home: string;
		resourcesHome: string;
		plan: unknown;
	}
) {
	return `
		import { CheckQueue } from ${JSON.stringify(queuePath)};
		import { executeCandidate } from ${JSON.stringify(executionPath)};
		import { ResourceQueueRepository } from ${JSON.stringify(resourceRepoPath)};
		Object.defineProperty(process, 'platform', { value: ${JSON.stringify(options.platform)}, configurable: true });
		const resources = new ResourceQueueRepository(${JSON.stringify(options.resourcesHome)});
		const publishSnapshot = () =>
			resources.saveSnapshot({
				status: 'available', sampledAt: Date.now(), logicalCores: 8, usableCores: 8,
				cpuUsedPercent: 0, cpuAvailableCores: 8, memoryTotalBytes: 16 * 2 ** 30,
				memoryAvailableBytes: 16 * 2 ** 30, memoryPressure: 'normal'
			});
		publishSnapshot();
		const keepFresh = setInterval(publishSnapshot, 500);
		const queue = new CheckQueue(${JSON.stringify(options.home)});
		const candidate = {
			repo: ${JSON.stringify(repo)},
			base: ${JSON.stringify(commit)},
			commit: ${JSON.stringify(commit)},
			tree: ${JSON.stringify(tree)}
		};
		queue.storePlan(candidate, ${JSON.stringify(options.plan)});
		try {
			const outcome = await executeCandidate(queue, candidate, false, new AbortController().signal);
			console.log(JSON.stringify(outcome));
		} finally {
			clearInterval(keepFresh);
			queue.close();
			resources.close();
		}
	`;
}

function runExecution(
	folder: string,
	options: {
		platform: typeof process.platform;
		display?: string;
		nodeName: string;
		checkId: string;
		command: string;
	}
) {
	const { repo, commit, tree } = setupRepo(folder);
	const home = join(folder, 'home');
	const resourcesHome = join(folder, 'resources');
	mkdirSync(join(folder, '.config/harness'), { recursive: true });
	writeFileSync(
		join(folder, '.config/harness/tracker.json'),
		JSON.stringify({ node: options.nodeName })
	);
	const plan = {
		mode: 'focused',
		importsChecked: true,
		checks: [
			{
				id: options.checkId,
				command: ['/bin/sh', '-c', options.command],
				browser: true,
				timeoutMs: 30_000
			}
		]
	};
	const script = executionScript(repo, commit, tree, {
		platform: options.platform,
		home,
		resourcesHome,
		plan
	});
	const env: Record<string, string | undefined> = {
		...process.env,
		HOME: folder,
		HARNESS_RESOURCES_HOME: resourcesHome,
		HARNESS_RESOURCE_LEASE: ''
	};
	delete env.GITHUB_ACTIONS;
	delete env.DISPLAY;
	delete env.WAYLAND_DISPLAY;
	if (options.display) env.DISPLAY = options.display;
	const stdout = execFileSync('bun', ['-e', script], { env, encoding: 'utf8', timeout: 120_000 });
	return JSON.parse(stdout) as {
		status: string;
		detail?: string;
		requiredHost?: string;
		checks: unknown[];
	};
}

test('headless Linux without a display blocks native desktop E2E instead of launching and failing', () => {
	const folder = mkdtempSync(join(tmpdir(), 'harness-sched-headless-'));
	try {
		const outcome = runExecution(folder, {
			platform: 'linux',
			nodeName: 'dcnuc3',
			checkId: 'game-authoring:native-game-authoring',
			command: 'node marker.mjs # playwright tests/e2e/game-native.spec.ts'
		});
		expect(outcome.status).toBe('blocked');
		expect(outcome.requiredHost).toBe('harbor-mbp-2');
		expect(outcome.detail).toContain('harbor-mbp-2');
		expect(outcome.checks).toEqual([]);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});

test('headless Linux without a display still runs ordinary headless browser E2E checks', () => {
	const folder = mkdtempSync(join(tmpdir(), 'harness-sched-chromium-'));
	try {
		const outcome = runExecution(folder, {
			platform: 'linux',
			nodeName: 'dcnuc3',
			checkId: 'packages/desktop/tests/e2e/ui-hosted.spec.ts',
			command: 'node -e "process.exit(0)" # playwright tests/e2e/ui-hosted.spec.ts'
		});
		expect(outcome.status).toBe('passed');
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});

test('Linux with a display runs native desktop E2E checks', () => {
	const folder = mkdtempSync(join(tmpdir(), 'harness-sched-xvfb-'));
	try {
		const outcome = runExecution(folder, {
			platform: 'linux',
			display: ':99',
			nodeName: 'dcnuc3',
			checkId: 'game-authoring:native-game-authoring',
			command: 'node marker.mjs # playwright tests/e2e/game-native.spec.ts'
		});
		expect(outcome.status).toBe('passed');
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});

test('non-runner Mac blocks native desktop E2E checks', () => {
	const folder = mkdtempSync(join(tmpdir(), 'harness-sched-mac-'));
	try {
		const outcome = runExecution(folder, {
			platform: 'darwin',
			nodeName: 'daniel-primary-mbp',
			checkId: 'game-authoring:native-game-authoring',
			command: 'node marker.mjs # playwright tests/e2e/game-native.spec.ts'
		});
		expect(outcome.status).toBe('blocked');
		expect(outcome.requiredHost).toBe('harbor-mbp-2');
		expect(outcome.detail).toContain('harbor-mbp-2');
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});
