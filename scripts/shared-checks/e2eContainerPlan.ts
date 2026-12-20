import { join } from 'node:path';
import {
	loadE2eConfigFile,
	isPinnedImageReference,
	type E2eConfig,
	type E2eProfileName
} from '../../packages/e2e-gate/src';
import type { SharedCheck } from './sharedCheck.types';

/** Build a cache-keyed SharedCheck for a containerized suite in harness.e2e.json. */
export async function planContainerE2eCheck(
	repoDir: string,
	suiteName: string,
	profileOverride?: E2eProfileName,
	seedOverride?: number,
	kind = 'module'
): Promise<SharedCheck | null> {
	const config = await loadE2eConfigFile(join(repoDir, 'harness.e2e.json'));
	return containerCheck(config, suiteName, kind, profileOverride, seedOverride);
}

function containerCheck(
	config: E2eConfig,
	suiteName: string,
	kind: string,
	profileOverride?: E2eProfileName,
	seedOverride?: number
): SharedCheck | null {
	const suite = config.suites[suiteName];
	if (!suite || suite.runtime !== 'container') return null;
	const profile = profileOverride ?? suite.profile ?? config.gate.defaultProfile;
	const seed = seedOverride ?? config.gate.defaultSeed;
	return {
		id: `e2e:container:${suiteName}`,
		cwd: '.',
		timeoutMs: suite.timeoutMs ?? config.resources.timeoutMs,
		browser: true,
		command: [
			'bun',
			'src/index.ts',
			'test',
			'e2e',
			kind,
			'--suite',
			suiteName,
			'--profile',
			profile,
			'--seed',
			String(seed)
		],
		e2eContainer: {
			image: config.image,
			cpus: config.resources.cpus,
			memoryMiB: config.resources.memoryMiB,
			suite: suiteName,
			profile,
			seed
		}
	};
}

const kinds = new Set(['module', 'page', 'component', 'factory']);
const profiles = new Set(['good-lte', 'bad-lte', '3g', 'flaky', 'offline', 'dead-zone']);

/** Only admit the exact container command shape for the signed plan. */
export function isContainerizedLinuxCheck(check: SharedCheck): boolean {
	const info = check.e2eContainer;
	if (!info || !check.browser || check.cwd !== '.' || check.id !== 'e2e:container:' + info.suite)
		return false;
	const kind = check.command[4];
	if (
		!kinds.has(kind) ||
		!profiles.has(info.profile) ||
		!Number.isSafeInteger(info.seed) ||
		info.seed < 1 ||
		info.seed > 2147483647 ||
		!isPinnedImageReference(info.image) ||
		!Number.isFinite(info.cpus) ||
		info.cpus <= 0 ||
		!Number.isSafeInteger(info.memoryMiB) ||
		info.memoryMiB < 1 ||
		!/^[\w.-]+$/.test(info.suite)
	)
		return false;
	return (
		JSON.stringify(check.command) ===
		JSON.stringify([
			'bun',
			'src/index.ts',
			'test',
			'e2e',
			kind,
			'--suite',
			info.suite,
			'--profile',
			info.profile,
			'--seed',
			String(info.seed)
		])
	);
}

export async function runTestFactoryE2e(
	kind: string,
	options: { suite?: string; cases?: string; profile?: string; seed?: string; dryRun?: boolean }
): Promise<number> {
	if (!kinds.has(kind)) throw new Error('Expected module, page, factory or component.');
	if (Boolean(options.suite) === Boolean(options.cases))
		throw new Error('Specify exactly one of --suite or --cases.');
	if (options.cases) {
		if (options.profile || options.seed || options.dryRun)
			throw new Error('Network and dry-run flags require a configured suite.');
		const { runContractTester } = await import('../contract-tester');
		return runContractTester(['--experimental', options.cases, '--workers', '1']);
	}
	const suite = options.suite!;
	const config = await loadE2eConfigFile(join(process.cwd(), 'harness.e2e.json'));
	if (!Object.hasOwn(config.suites, suite)) throw new Error('Unknown E2E suite: ' + suite);
	const runtime = config.suites[suite].runtime;
	const check = containerCheck(
		config,
		suite,
		kind,
		options.profile as E2eProfileName,
		options.seed === undefined ? undefined : Number(options.seed)
	);
	if (check && !isContainerizedLinuxCheck(check))
		throw new Error('Invalid suite, profile or seed.');
	const hosts = runtime === 'container' ? ['dcnuc3', 'harbor-mbp-2'] : ['harbor-mbp-2'];
	if (options.dryRun) {
		console.log(JSON.stringify({ kind, suite, runtime, hosts, check, executed: false }));
		return 0;
	}
	if (!check)
		throw new Error(
			'The ' + runtime + ' executor is unavailable. No container substitution was made.'
		);
	if (config.credentials?.envFromVault.length)
		throw new Error('Credentialed suites require a reviewed Vault adapter.');
	const { isUiPartTesterHost } =
		await import('../../src/commands/development-tooling/factory-command/factoryRunUiPartHost');
	if (!isUiPartTesterHost())
		throw new Error('Submit browser suites through the shared queue on an eligible host.');
	const { runE2eContainerSuite } =
		await import('../../src/commands/execution-runtimes/e2e-runner/e2eContainerRunner');
	const result = await runE2eContainerSuite({
		suite,
		profile: check.e2eContainer!.profile as E2eProfileName,
		seed: check.e2eContainer!.seed
	});
	return result.exitCode;
}

// Only replace a whole configured command. A filtered run must keep its original coverage.
export function configuredSuiteCheck(
	config: E2eConfig,
	cwd: string,
	command: string
): SharedCheck | null {
	const matches = Object.entries(config.suites).filter(([, suite]) => {
		if (
			suite.runtime !== 'container' ||
			(suite.target && suite.target !== 'local') ||
			config.credentials?.envFromVault.length
		)
			return false;
		const args = suite.command;
		if (!args.every((arg) => /^[a-zA-Z0-9._:@/-]+$/.test(arg))) return false;
		if (cwd === '.') return args.join(' ') === command;
		return (
			args.slice(0, 4).join(' ') === 'bun run --cwd ' + cwd &&
			command === 'bun run ' + args.slice(4).join(' ')
		);
	});
	if (matches.length !== 1) return null;
	return containerCheck(config, matches[0][0], 'module');
}
