import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { E2eConfig } from '../../../../packages/e2e-gate/src';
import type { E2eRunOptions } from './e2eRunner.types';
import type { E2eContainerArgInput } from './e2eRunner.types';
import { pageMetricsArgs } from './e2ePageHistory';

const BUN_CACHE_VOLUME = 'harness-e2e-bun-cache';

/** Build the hardened `docker run` argument vector for a containerized E2E suite. */
export function buildContainerRunArgs(input: E2eContainerArgInput): string[] {
	const { resources } = input.config;
	const args = [
		'run',
		'--rm',
		'--init',
		'--name',
		input.containerName,
		'--label',
		`harness.e2e.owner=${input.ownerLabel}`,
		'--cap-drop=ALL',
		'--security-opt=no-new-privileges',
		'--read-only',
		'--tmpfs',
		'/tmp:rw,noexec,nosuid,size=512m',
		`--cpus=${resources.cpus}`,
		`--memory=${resources.memoryMiB}m`,
		`--memory-swap=${resources.memoryMiB}m`,
		`--shm-size=${resources.shmMiB}m`,
		'--pids-limit=512'
	];
	if (input.target === 'local') {
		args.push('--network=none');
	}
	args.push(
		'-v',
		`${input.workspaceDir}:/workspace`,
		'-v',
		`${input.artifactsDir}:/artifacts`,
		'-v',
		`${BUN_CACHE_VOLUME}:/cache/bun`,
		'-e',
		`HARNESS_E2E_SUITE=${input.suiteName}`,
		'-e',
		`HARNESS_E2E_PROFILE=${input.profile}`,
		'-e',
		`HARNESS_E2E_SEED=${input.seed}`,
		'-e',
		`HARNESS_E2E_TARGET=${input.target}`,
		'-e',
		`HARNESS_E2E_BUDGET_MODE=${input.budgetMode}`,
		'-e',
		'HEADLESS_RUN_ARTIFACTS=/artifacts'
	);
	if (input.focusedFile) args.push('-e', 'HARNESS_E2E_CONFIG=/artifacts/' + input.focusedFile);
	if (input.secretEnvFile) {
		args.push('-v', `${input.secretEnvFile}:/run/secrets/e2e.env:ro`);
	}
	args.push(...pageMetricsArgs(input.pageMetrics), input.config.image);
	return args;
}

const preview = 'ENTITY_PREVIEW_HOME=output/entity-preview';
const previewConfig = '--config test/entityPreviewPlaywright.ts ';
export function playwrightSelector(command: string) {
	const prefix = 'bun x playwright test ';
	const start = command.startsWith(preview + ' ') ? preview + ' ' + prefix : prefix;
	if (!command.startsWith(start)) return undefined;
	const focus = command.slice(start.length);
	return focus.startsWith(previewConfig) === (start !== prefix) ? focus : undefined;
}

// These are the two reviewed workspace test:e2e commands and their standard
// Playwright selectors. Never evaluate a candidate shell string.
export function focusedPlaywright(command: readonly string[], focus: string) {
	const cwd = command[3];
	if (
		!['packages/reports', 'packages/hub'].includes(cwd) ||
		JSON.stringify(command) !== JSON.stringify(['bun', 'run', '--cwd', cwd, 'test:e2e'])
	)
		return undefined;
	if (!validFocus(focus) || (cwd !== 'packages/reports' && focus.startsWith('--config')))
		return undefined;
	return [
		'/bin/sh',
		'-c',
		'cd "$1" && shift && exec "$@"',
		'playwright',
		cwd,
		...(focus.startsWith(previewConfig) ? ['env', preview] : []),
		'bun',
		'x',
		'playwright',
		'test',
		...focus.split(' '),
		...(!focus.startsWith('--config') && focus.includes(' ') ? ['--workers=1'] : [])
	];
}

function validSpecs(selectors: string[], spec: RegExp) {
	return selectors.length <= 20 && selectors.every((path) => spec.test(path));
}
export function validFocus(focus: string) {
	if (typeof focus !== 'string' || !focus || focus.length > 512) return false;
	const spec = /^(?:[A-Za-z0-9_][\w.-]*\/)*[A-Za-z0-9_][\w.-]*\.spec\.[jt]s$/;
	const selectors = focus.split(' ', 21);
	if (!focus.startsWith('--config')) return validSpecs(selectors, spec);
	if (focus.startsWith(previewConfig)) return spec.test(focus.slice(previewConfig.length));
	const args = focus.split(' ');
	return (
		args[0] === '--config' &&
		/^src\/configs\/development-tooling\/(?:shell|picker)PlaywrightConfig\.ts$/.test(args[1]) &&
		(args.length === 2 || (args.length === 3 && spec.test(args[2])))
	);
}

// Expose only a fresh, credential-free suite config through the existing guest artifacts mount.
export async function writeFocusedConfig(
	config: E2eConfig,
	options: E2eRunOptions,
	dir: string,
	name: string
) {
	const suite = config.suites[options.suite];
	const command =
		options.focus === undefined
			? workspacePlaywright(suite.command, options.workspace)
			: focusedPlaywright(suite.command, options.focus);
	if (!command && options.focus === undefined && !options.workspace) return undefined;
	if (!command || (suite.target ?? 'local') !== 'local' || config.credentials?.envFromVault.length)
		throw new Error('Invalid focused suite');
	const file = name + '.json';
	const suites = { ...config.suites, [options.suite]: { ...suite, command } };
	await writeFile(join(dir, file), JSON.stringify({ ...config, suites }), {
		flag: 'wx',
		mode: 0o644
	});
	return file;
}

// Resolve app scripts inside the guest so its suite never submits another container.
export function workspacePlaywright(
	command: readonly string[],
	workspace?: E2eRunOptions['workspace']
) {
	const cwd = command[3];
	if (JSON.stringify(command) !== JSON.stringify(['bun', 'run', '--cwd', cwd, 'test:e2e']))
		return undefined;
	const app = cwd.split('/')[1];
	if (!['packages/hub', 'packages/desktop', 'packages/reports'].includes(cwd)) return undefined;
	const { name, args } = workspace ?? { name: app + '-web', args: [] };
	if (!name.startsWith(app + '-')) return undefined;
	const shell =
		'bun x --no-install playwright test --config src/configs/development-tooling/shellPlaywrightConfig.ts';
	const entities =
		'ENTITY_PREVIEW_HOME=output/entity-preview bun x --no-install playwright test --config test/entityPreviewPlaywright.ts';
	const picker =
		'bun x --no-install playwright test --config src/configs/development-tooling/pickerPlaywrightConfig.ts';
	const commands = new Map([
		['hub-web', 'bun x --no-install playwright test'],
		['desktop-web', 'bun x --no-install playwright test --project=chromium'],
		['reports-shell', shell],
		['reports-entities', entities],
		['reports-picker', picker],
		[
			'reports-web',
			[
				'PROJECT_REPORTS_ASSET_STORAGE=local bun x --no-install playwright test',
				shell,
				entities,
				picker
			].join(' && ')
		]
	]);
	if (app === 'desktop' && args.some((arg) => /^--(?:project|config)(?:=|$)|^-c/.test(arg)))
		throw new Error('Desktop browser project is fixed.');
	const run = commands.get(name);
	if (!run) return undefined;
	return ['/bin/sh', '-c', 'cd "$1" && shift && ' + run + ' "$@"', 'playwright', cwd, ...args];
}
