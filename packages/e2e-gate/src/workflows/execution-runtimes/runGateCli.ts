import type {
	E2eAllowedOrigin,
	E2eProfileName,
	E2eTargetName
} from '../../validators/verification-evidence/E2eConfig.types';
import { E2eConfigError } from '../../validators/verification-evidence/E2eConfigError';
import { validateTargetUrl } from '../../validators/verification-evidence/e2eTargetAllowlist';
import { E2eFaultOrigin } from '../../services/networking-security/E2eFaultOrigin';
import { E2eNetworkGate } from '../../services/networking-security/E2eNetworkGate';
import { NETWORK_PROFILES } from '../../services/networking-security/networkProfiles';
import type { GateCliArgs } from './e2eCli.types';

function readFlag(argv: readonly string[], name: string): string | undefined {
	const idx = argv.indexOf(name);
	if (idx === -1) return undefined;
	return argv[idx + 1];
}

function parseProfileArg(raw: string | undefined): E2eProfileName {
	if (!raw) return 'good-lte';
	if (!Object.hasOwn(NETWORK_PROFILES, raw)) {
		throw new E2eConfigError(`Unknown profile "${raw}".`);
	}
	return raw as E2eProfileName;
}

/** Parse CLI arguments for the standalone e2e-gate process. */
export function parseGateCliArgs(argv: readonly string[]): GateCliArgs {
	return {
		port: Number(readFlag(argv, '--port') ?? '18778'),
		controlPort: Number(readFlag(argv, '--control-port') ?? '18779'),
		profile: parseProfileArg(readFlag(argv, '--profile')),
		seed: Number(readFlag(argv, '--seed') ?? '1'),
		stateFile: readFlag(argv, '--state-file'),
		allowedOriginsRaw: readFlag(argv, '--allowed-origins'),
		faultUpstream: readFlag(argv, '--fault-upstream'),
		faultTarget: (readFlag(argv, '--fault-target') as E2eTargetName | undefined) ?? 'local',
		faultPort: Number(readFlag(argv, '--fault-port') ?? '3345'),
		faultLog: readFlag(argv, '--fault-log')
	};
}

function parseAllowedOrigins(raw: string | undefined): E2eAllowedOrigin[] {
	if (!raw) return [];
	const origins: E2eAllowedOrigin[] = [];
	for (const entry of raw
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean)) {
		const res = validateTargetUrl('dev', entry);
		if (!res.ok) throw new E2eConfigError(res.reason);
		origins.push(res.origin);
	}
	return origins;
}

/** Start the standalone network gate (and optional fault origin) until SIGTERM/SIGINT. */
export async function runGateCli(argv: readonly string[]): Promise<void> {
	const args = parseGateCliArgs(argv);
	const allowedOrigins = parseAllowedOrigins(args.allowedOriginsRaw);
	let origin: E2eFaultOrigin | null = null;
	if (args.faultUpstream) {
		origin = new E2eFaultOrigin({
			upstreamUrl: args.faultUpstream,
			targetName: args.faultTarget,
			port: args.faultPort,
			logFile: args.faultLog
		});
		await origin.start();
	}
	const gate = new E2eNetworkGate({
		port: args.port,
		controlPort: args.controlPort,
		profile: args.profile,
		seed: args.seed,
		stateFile: args.stateFile,
		allowedOrigins,
		onFaultsUpdate: (cfg) => origin?.setFaults(cfg)
	});
	const { proxyPort, controlPort } = await gate.start();
	console.log(
		JSON.stringify({
			ready: true,
			proxyPort,
			controlPort,
			faultPort: origin?.port ?? null,
			profile: args.profile,
			seed: args.seed
		})
	);
	const shutdown = async () => {
		await gate.stop();
		if (origin) await origin.stop();
		process.exit(0);
	};
	process.once('SIGTERM', () => void shutdown());
	process.once('SIGINT', () => void shutdown());
}
