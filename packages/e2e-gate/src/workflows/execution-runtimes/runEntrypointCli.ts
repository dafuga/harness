import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
	E2eAllowedOrigin,
	E2eConfig,
	E2eProfileName,
	E2eTargetName
} from '../../validators/verification-evidence/E2eConfig.types';
import { E2eConfigError } from '../../validators/verification-evidence/E2eConfigError';
import { loadE2eConfigFile } from '../../validators/verification-evidence/E2eConfigValidator';
import { validateTargetUrl } from '../../validators/verification-evidence/e2eTargetAllowlist';
import { E2eFaultOrigin } from '../../services/networking-security/E2eFaultOrigin';
import { E2eNetworkGate } from '../../services/networking-security/E2eNetworkGate';
import type { EntrypointSummary } from './e2eCli.types';
import { runBudgetCli } from './runBudgetCli';

async function waitForReadyUrl(url: string, timeoutMs: number): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		try {
			const res = await fetch(url);
			if (res.ok) return;
		} catch {
			// retry until deadline
		}
		await new Promise((r) => setTimeout(r, 250));
	}
	throw new E2eConfigError(`Timed out waiting for server readyUrl: ${url}`);
}

function resolveAllowedOrigins(config: E2eConfig): E2eAllowedOrigin[] {
	const origins: E2eAllowedOrigin[] = [];
	for (const [name, url] of Object.entries(config.targets.allowed)) {
		if (!url) continue;
		const res = validateTargetUrl(name as E2eTargetName, url);
		if (!res.ok) throw new E2eConfigError(res.reason);
		origins.push(res.origin);
	}
	return origins;
}

function buildSuiteEnv(
	proxyPort: number,
	controlPort: number,
	faultPort: number | null,
	artifactsDir: string
): Record<string, string> {
	const proxyUrl = `http://127.0.0.1:${proxyPort}`;
	const env: Record<string, string> = {
		...Object.fromEntries(
			Object.entries(process.env).filter(
				(entry): entry is [string, string] => entry[1] !== undefined
			)
		),
		HTTP_PROXY: proxyUrl,
		HTTPS_PROXY: proxyUrl,
		HARNESS_E2E_GATE_PROXY_URL: proxyUrl,
		HARNESS_E2E_GATE_CONTROL_URL: `http://127.0.0.1:${controlPort}`,
		HEADLESS_RUN_ARTIFACTS: artifactsDir,
		PLAYWRIGHT_OUTPUT_DIR: join(artifactsDir, 'playwright')
	};
	if (faultPort !== null) env.HARNESS_E2E_FAULT_ORIGIN_URL = `http://127.0.0.1:${faultPort}`;
	return env;
}

async function resolveSettings(envMap: Record<string, string | undefined>) {
	const configPath = envMap.HARNESS_E2E_CONFIG ?? 'harness.tester.json';
	const config = await loadE2eConfigFile(configPath);
	const suiteName = envMap.HARNESS_E2E_SUITE ?? Object.keys(config.suites)[0];
	const suite = config.suites[suiteName];
	if (!suite) throw new E2eConfigError(`Unknown suite "${suiteName}".`);
	const profile =
		(envMap.HARNESS_E2E_PROFILE as E2eProfileName | undefined) ??
		suite.profile ??
		config.gate.defaultProfile;
	const seed = Number(envMap.HARNESS_E2E_SEED ?? String(config.gate.defaultSeed));
	const target =
		(envMap.HARNESS_E2E_TARGET as E2eTargetName | undefined) ?? suite.target ?? 'local';
	const targetUrl = config.targets.allowed[target];
	if (!targetUrl) throw new E2eConfigError(`Target "${target}" is not in targets.allowed.`);
	return { config, suiteName, suite, profile, seed, target, targetUrl };
}

async function maybeRunBudget(
	config: E2eConfig,
	budgetGate: boolean | undefined,
	artifactsDir: string,
	modeOverride: string | undefined
): Promise<boolean | null> {
	if (!budgetGate || !config.budgets) return null;
	const mode = modeOverride ?? config.budgets.prMode;
	const code = await runBudgetCli([
		'--budget-file',
		config.budgets.file,
		'--perf-dir',
		join(artifactsDir, 'perf'),
		'--artifacts-dir',
		artifactsDir,
		'--mode',
		mode
	]);
	return code === 0;
}

async function startGateServices(
	config: E2eConfig,
	opts: { targetUrl: string; target: E2eTargetName; profile: E2eProfileName; seed: number },
	artifactsDir: string
): Promise<{ gate: E2eNetworkGate; origin: E2eFaultOrigin | null }> {
	let origin: E2eFaultOrigin | null = null;
	if (config.gate.faultOrigin) {
		origin = new E2eFaultOrigin({
			upstreamUrl: opts.targetUrl,
			targetName: opts.target,
			port: 0,
			logFile: join(artifactsDir, 'origin-requests.ndjson')
		});
		await origin.start();
	}
	const gate = new E2eNetworkGate({
		port: 0,
		controlPort: 0,
		profile: opts.profile,
		seed: opts.seed,
		allowedOrigins: resolveAllowedOrigins(config),
		onFaultsUpdate: (cfg) => origin?.setFaults(cfg)
	});
	await gate.start();
	return { gate, origin };
}

async function startOptionalServer(config: E2eConfig): Promise<ChildProcess | null> {
	if (!config.server) return null;
	const [cmd, ...args] = config.server.command;
	const proc = spawn(cmd, args, {
		env: { ...process.env, ...config.server.env },
		stdio: 'inherit'
	});
	await waitForReadyUrl(config.server.readyUrl, config.server.readyTimeoutMs);
	return proc;
}

function runCommand(command: readonly string[], env: Record<string, string>): Promise<number> {
	const [cmd, ...args] = command;
	return new Promise((resolve) => {
		const child = spawn(cmd, args, { env, stdio: 'inherit' });
		child.on('error', () => resolve(1));
		child.on('close', (code) => resolve(code ?? 1));
	});
}

function combineExitCode(suiteCode: number, budgetOk: boolean | null): number {
	if (suiteCode !== 0) return suiteCode;
	return budgetOk === false ? 1 : 0;
}

/** In-container entrypoint: starts gate/origin/server, runs suite + budget gate, writes summary. */
export async function runEntrypointCli(
	envMap: Record<string, string | undefined> = process.env
): Promise<number> {
	const startedAt = new Date();
	const artifactsDir = envMap.HEADLESS_RUN_ARTIFACTS ?? '/artifacts';
	await mkdir(artifactsDir, { recursive: true });
	const settings = await resolveSettings(envMap);
	const { gate, origin } = await startGateServices(settings.config, settings, artifactsDir);
	let serverProc: ChildProcess | null = null;
	try {
		serverProc = await startOptionalServer(settings.config);
		const suiteCode = await runCommand(
			settings.suite.command,
			buildSuiteEnv(gate.proxyPort, gate.controlPort, origin?.port ?? null, artifactsDir)
		);
		const budgetOk = await maybeRunBudget(
			settings.config,
			settings.suite.budgetGate,
			artifactsDir,
			envMap.HARNESS_E2E_BUDGET_MODE
		);
		const exitCode = combineExitCode(suiteCode, budgetOk);
		const finishedAt = new Date();
		const summary: EntrypointSummary = {
			suite: settings.suiteName,
			profile: settings.profile,
			seed: settings.seed,
			target: settings.target,
			runtimeUsed: 'container',
			imageDigest: envMap.HARNESS_E2E_IMAGE_DIGEST ?? null,
			gitSha: envMap.HARNESS_E2E_GIT_SHA ?? null,
			exitCode,
			budgetOk,
			durationMs: finishedAt.getTime() - startedAt.getTime(),
			startedAt: startedAt.toISOString(),
			finishedAt: finishedAt.toISOString(),
			gateStats: gate.getStats()
		};
		await writeFile(
			join(artifactsDir, 'gate-stats.json'),
			JSON.stringify(gate.getStats(), null, 2)
		);
		await writeFile(join(artifactsDir, 'run-summary.json'), JSON.stringify(summary, null, 2));
		return exitCode;
	} finally {
		if (serverProc) serverProc.kill();
		await gate.stop();
		if (origin) await origin.stop();
	}
}
