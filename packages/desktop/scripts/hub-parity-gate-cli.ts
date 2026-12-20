// @harness-uid u_hubparitycli1
import { readFileSync } from 'node:fs';
import { evaluateHubParityGate, hubParityMaxAgeMs, isolatedParityOrigin } from './hub-parity-gate';
import { parseHubParityEvidence, probeHubOrigin } from './hub-parity-gate-evidence';
import type { HubParityEvidence, HubParityMode, HubParityProbe } from './hub-parity-gate.types';

const modes: HubParityMode[] = ['signed-out', 'signed-in-mac', 'signed-in-ios'];
const usage =
	'usage: hub-parity-gate --mode signed-out|signed-in-mac|signed-in-ios [--evidence file] [--origin url] [--now iso] [--max-age-minutes n] [--json]';

function option(args: string[], name: string): string | undefined {
	const index = args.indexOf(name);
	return index >= 0 ? args[index + 1] : undefined;
}

function emptyEvidence(observedAt: string, origin: string): HubParityEvidence {
	return {
		observedAt,
		environmentOwner: '',
		origin,
		buildRevision: '',
		database: { isolated: false, migrated: false },
		ownerSignIn: { configured: false, verified: false },
		handoff: { macBrowserReturn: false, iosSimulatorAdapter: false },
		overview: { authorized: false, populated: false }
	};
}

function readEvidence(file: string): ReturnType<typeof parseHubParityEvidence> {
	let raw: unknown;
	try {
		raw = JSON.parse(readFileSync(file, 'utf8')) as unknown;
	} catch {
		return { error: `cannot read evidence file ${file}` };
	}
	return parseHubParityEvidence(raw);
}

async function withProbe(
	evidence: HubParityEvidence,
	origin: string
): Promise<{ evidence: HubParityEvidence; probe: HubParityProbe } | { error: string }> {
	if (!isolatedParityOrigin(origin))
		return { error: 'probe origin must be a canonical isolated HTTPS origin' };
	if (origin !== evidence.origin)
		return { error: 'probe origin must match the recorded native origin' };
	const probe = await probeHubOrigin(origin);
	return {
		evidence: {
			...evidence,
			ownerSignIn: { ...evidence.ownerSignIn, configured: probe.configured }
		},
		probe
	};
}

function printVerdict(
	verdict: ReturnType<typeof evaluateHubParityGate>,
	probe: HubParityProbe | undefined,
	json: boolean
): number {
	if (json) console.log(JSON.stringify({ ...verdict, probe }, null, '\t'));
	else if (verdict.ready)
		console.log(`READY ${verdict.mode}: Hub parity gate passed at ${verdict.checkedAt}`);
	else
		for (const item of verdict.blockers)
			console.log(
				`BLOCKED ${verdict.mode} ${item.prerequisite}: ${item.reason} (dependency: ${item.dependency})`
			);
	return verdict.ready ? 0 : 2;
}

async function resolveEvidence(
	args: string[],
	mode: HubParityMode
): Promise<{ evidence: HubParityEvidence; probe?: HubParityProbe } | { error: string }> {
	const file = option(args, '--evidence');
	const origin = option(args, '--origin');
	let evidence: HubParityEvidence;
	if (file) {
		const read = readEvidence(file);
		if ('error' in read) return read;
		evidence = read.evidence;
	} else if (origin) evidence = emptyEvidence(new Date().toISOString(), origin);
	else if (mode === 'signed-out') evidence = emptyEvidence(new Date().toISOString(), '');
	else
		return {
			error:
				'--evidence is required for signed-in modes (or --origin for a probe-only blockers report)'
		};
	if (!origin) return { evidence };
	const probed = await withProbe(evidence, origin);
	if ('error' in probed) return probed;
	return { evidence: probed.evidence, probe: probed.probe };
}

async function main(): Promise<number> {
	const args = process.argv.slice(2);
	const mode = option(args, '--mode') as HubParityMode | undefined;
	if (!mode || !modes.includes(mode)) {
		console.error(usage);
		return 1;
	}
	const resolved = await resolveEvidence(args, mode);
	if ('error' in resolved) {
		console.error(resolved.error);
		return 1;
	}
	const { evidence, probe } = resolved;
	const nowText = option(args, '--now');
	const now = nowText ? Date.parse(nowText) : Date.now();
	if (!Number.isFinite(now)) {
		console.error('--now must be an ISO timestamp');
		return 1;
	}
	const maxAgeMinutes = Number(option(args, '--max-age-minutes') ?? '30');
	const maxAgeMs = Number.isFinite(maxAgeMinutes) ? maxAgeMinutes * 60_000 : hubParityMaxAgeMs;
	return printVerdict(
		evaluateHubParityGate(evidence, mode, now, maxAgeMs),
		probe,
		args.includes('--json')
	);
}

if (import.meta.main) {
	void main().then(
		(code) => process.exit(code),
		(error: unknown) => {
			console.error(error instanceof Error ? error.message : error);
			process.exit(1);
		}
	);
}
