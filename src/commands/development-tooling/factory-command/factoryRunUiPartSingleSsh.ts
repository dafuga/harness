// Single-SSH UI part transport: holds one tracker host-work lease for the
// entire try (HEAD check, stdin tar with byte+sha256 check, remote runner,
// stdout tar with byte+sha256 check, and exact-folder EXIT-trap cleanup).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import {
	requireUiPartTransport,
	uiPartTransportFail,
	uiPartTransportQuoted,
	uiPartTransportSha256,
	UI_PART_REMOTE_RUNNER,
	UI_PART_REMOTE_STAGE_ROOT,
	UI_PART_TRANSPORT_HOST
} from './factoryRunUiPartTransport';
import {
	checkUiPartCommandCommit,
	checkUiPartTransportLocalRepoRoot,
	checkUiPartTransportRepoDir,
	checkUiPartTransportStageDir
} from './factoryRunUiPartTransportPlan';
import {
	redactUiPartTransportText,
	verifyUiPartReturnedProof
} from './factoryRunUiPartTransportExecute';
import type { UiPartTransportPlan } from './factoryRunUiPartTransport.types';

const quoted = uiPartTransportQuoted;
const sha256 = uiPartTransportSha256;
const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;
const STAGE_RE = /^\.cache\/harness-ui-part-transport\/part-[a-f0-9]{12}(?:-[a-f0-9]{8,32})?$/;
const OUT_HEADER_RE = /^HARNESS_OUT_TAR bytes=(\d+) sha256=([a-f0-9]{64})\n/;

export type SingleSshRunner = (
	argv: string[],
	stdin: Buffer
) => Promise<{ exitCode: number; stdout: Buffer; stderr: string }>;

export type SingleSshSpec = {
	stage: string;
	planRef: string;
	inTarPath: string;
	inTarBytes: number;
	inTarSha256: string;
	argv: string[];
	remoteCommand: string;
	pushArgv: string[];
};

function extractAttemptId(plan: UiPartTransportPlan): string | undefined {
	const runCmd = plan.steps.find((s) => s.id === 'run-remote')?.argv.at(-1) ?? '';
	const m = /--attempt-id '([a-f0-9]{8,32})'/.exec(runCmd);
	return m?.[1];
}

/** Build the single-SSH argv and tar input payload. Pure except for writing in.tar in stageDir. */
export function buildSingleSshSpec(
	plan: UiPartTransportPlan,
	options: { commandCommit?: string } = {}
): SingleSshSpec {
	const stageDir = checkUiPartTransportStageDir(plan.stageDir);
	checkUiPartTransportLocalRepoRoot(plan.localRepoRoot);
	const remoteRepoDir = checkUiPartTransportRepoDir(plan.remoteRepoDir);
	const commandCommit =
		options.commandCommit !== undefined ? checkUiPartCommandCommit(options.commandCommit) : undefined;
	const attemptId = extractAttemptId(plan);
	const suffix = attemptId ? `${plan.manifest.runId}-${attemptId}` : plan.manifest.runId;
	const stage = `${UI_PART_REMOTE_STAGE_ROOT}/${suffix}`;
	requireTransport(STAGE_RE.test(stage), 'Remote stage path refused');
	const planRef = `refs/harness/ui-plans/${suffix}`;

	const inTarPath = join(stageDir, 'in.tar');
	execFileSync('tar', ['-cf', inTarPath, '-C', stageDir, 'bundle.json', 'manifest.json', 'request.json', 'transfer.json']);
	const inTarBuf = readFileSync(inTarPath);
	const inTarBytes = inTarBuf.byteLength;
	const inTarSha256 = sha256(inTarBuf);

	const homeStage = `"$HOME/${stage}"`;
	const homeRepo = `"$HOME/${remoteRepoDir}"`;
	const headCheck = commandCommit
		? `remote_head=$(git -C ${homeRepo} rev-parse HEAD) && [ "$remote_head" = ${quoted(commandCommit)} ] || { echo "Command commit mismatch: local=${commandCommit} remote=$remote_head" >&2; exit 2; }; `
		: '';
	const runArgs =
		`--stage ${homeStage} --plan-commit ${quoted(plan.manifest.planCommit)}` +
		` --part ${quoted(plan.manifest.part)} --target ${quoted(plan.manifest.target)}` +
		(attemptId ? ` --attempt-id ${quoted(attemptId)}` : '');

	// Cleanup trap removes ONLY this try's exact folder below .cache/harness-ui-part-transport and its per-try ref.
	const remoteCommand = [
		`set -u`,
		`STAGE_DIR=${homeStage}`,
		`REPO_DIR=${homeRepo}`,
		`PLAN_REF=${quoted(planRef)}`,
		`cleanup() {`,
		`  (git -C "$REPO_DIR" -c core.hooksPath=/dev/null show-ref --verify --quiet "$PLAN_REF" && git -C "$REPO_DIR" -c core.hooksPath=/dev/null update-ref -d "$PLAN_REF" || true) >/dev/null 2>&1`,
		`  case "$STAGE_DIR" in "$HOME/.cache/harness-ui-part-transport/part-"*) rm -rf -- "$STAGE_DIR" ;; esac`,
		`}`,
		`trap cleanup EXIT`,
		headCheck ? headCheck.trim() : ':',
		`if ! git -C "$REPO_DIR" cat-file -e ${quoted(plan.manifest.planCommit)}^{commit} 2>/dev/null; then`,
		`  echo "HARNESS_PLAN_COMMIT_MISSING=1" >&2; exit 42`,
		`fi`,
		`git -C "$REPO_DIR" -c core.hooksPath=/dev/null update-ref "$PLAN_REF" ${quoted(plan.manifest.planCommit)}`,
		`mkdir -p "$STAGE_DIR"`,
		`cat > "$STAGE_DIR/in.tar"`,
		`got_bytes=$(wc -c < "$STAGE_DIR/in.tar" | tr -d ' ')`,
		`[ "$got_bytes" = "${inTarBytes}" ] || { echo "in.tar truncated: expected ${inTarBytes} got $got_bytes" >&2; exit 3; }`,
		`got_sha=$(shasum -a 256 "$STAGE_DIR/in.tar" | awk '{print $1}')`,
		`[ "$got_sha" = "${inTarSha256}" ] || { echo "in.tar sha256 mismatch: expected ${inTarSha256} got $got_sha" >&2; exit 4; }`,
		`tar -xf "$STAGE_DIR/in.tar" -C "$STAGE_DIR"`,
		`cd "$REPO_DIR" && export PATH="$HOME/.bun/bin:/opt/homebrew/bin:$PATH"`,
		`rc=0`,
		`bun ${quoted(UI_PART_REMOTE_RUNNER)} ${runArgs} 1>&2 || rc=$?`,
		`if [ -d "$STAGE_DIR/out" ]; then`,
		`  tar -cf "$STAGE_DIR/out.tar" -C "$STAGE_DIR/out" .`,
		`  out_bytes=$(wc -c < "$STAGE_DIR/out.tar" | tr -d ' ')`,
		`  out_sha=$(shasum -a 256 "$STAGE_DIR/out.tar" | awk '{print $1}')`,
		`  printf 'HARNESS_OUT_TAR bytes=%s sha256=%s\\n' "$out_bytes" "$out_sha"`,
		`  cat "$STAGE_DIR/out.tar"`,
		`fi`,
		`exit $rc`
	].join('\n');

	const argv = [
		'tracker',
		'host-work',
		'ssh',
		UI_PART_TRANSPORT_HOST,
		'--',
		'ssh',
		'-o',
		'BatchMode=yes',
		'-o',
		'ConnectTimeout=5',
		UI_PART_TRANSPORT_HOST,
		remoteCommand
	];
	const pushStep = plan.steps.find((s) => s.id === 'push-plan-commit');
	requireTransport(Boolean(pushStep), 'Missing push-plan-commit step');
	return {
		stage,
		planRef,
		inTarPath,
		inTarBytes,
		inTarSha256,
		argv,
		remoteCommand,
		pushArgv: [...pushStep!.argv]
	};
}

export function extractVerifiedOutTar(stdout: Buffer, returnedDir: string): boolean {
	if (!stdout.byteLength) return false;
	const nl = stdout.indexOf(0x0a);
	if (nl < 0) uiPartTransportFail('Returned tar header missing newline');
	const header = stdout.subarray(0, nl + 1).toString('utf8');
	const match = OUT_HEADER_RE.exec(header);
	if (!match) uiPartTransportFail('Returned tar header malformed');
	const expectedBytes = Number(match[1]);
	const expectedSha = match[2];
	const payload = stdout.subarray(nl + 1);
	requireTransport(
		payload.byteLength === expectedBytes,
		`Returned tar truncated: expected ${expectedBytes} bytes, got ${payload.byteLength}`
	);
	const actualSha = sha256(payload);
	requireTransport(
		actualSha === expectedSha,
		`Returned tar sha256 mismatch: expected ${expectedSha}, got ${actualSha}`
	);
	mkdirSync(returnedDir, { recursive: true });
	const outTarPath = join(returnedDir, '..', 'out.tar');
	writeFileSync(outTarPath, payload, { mode: 0o600 });
	execFileSync('tar', ['-xf', outTarPath, '-C', returnedDir]);
	return true;
}

export function createSingleSshTrackerRunner(
	options: { env?: Record<string, string | undefined>; cwd?: string } = {}
): SingleSshRunner {
	const bounded = new BoundedCommandAdapter();
	return async (argv, stdin) => {
		const env = options.env ?? process.env;
		const runId = env['TRACKER_RUN_ID'];
		requireTransport(
			typeof runId === 'string' && /^[1-9]\d*$/.test(runId),
			'TRACKER_RUN_ID must be a positive integer'
		);
		const res = await bounded.run('tracker', argv.slice(1), {
			cwd: options.cwd ?? process.cwd(),
			timeoutMs: 600_000,
			maxBuffer: 64 * 1024 * 1024,
			input: stdin,
			env: { META_API_KEY: undefined, TRACKER_RUN_ID: runId }
		});
		return { exitCode: res.code, stdout: res.stdout, stderr: res.stderr };
	};
}

export async function executeUiPartSingleSshTransport(
	plan: UiPartTransportPlan,
	runner: SingleSshRunner,
	options: { commandCommit?: string; env?: Record<string, string | undefined> } = {}
): Promise<{ ok: true; proof: Record<string, unknown>; pushedPlan: boolean }> {
	const env = options.env ?? process.env;
	requireTransport(!env['META_API_KEY'], 'META_API_KEY must be unset (subscription only)');
	const spec = buildSingleSshSpec(plan, { commandCommit: options.commandCommit });
	const inTar = readFileSync(spec.inTarPath);
	let res = await runner([...spec.argv], inTar);
	let pushedPlan = false;
	if (res.exitCode === 42 && res.stderr.includes('HARNESS_PLAN_COMMIT_MISSING=1')) {
		const pushRes = await runner([...spec.pushArgv], Buffer.alloc(0));
		if (pushRes.exitCode !== 0) {
			throw Object.assign(new Error('Transport step failed: push-plan-commit'), {
				code: 'UI_PART_TRANSPORT_FAILED',
				transportStep: 'push-plan-commit',
				exitCode: pushRes.exitCode,
				stderr: redactUiPartTransportText(pushRes.stderr || pushRes.stdout.toString('utf8'))
			});
		}
		pushedPlan = true;
		res = await runner([...spec.argv], inTar);
	}
	const returnedDir = join(plan.stageDir, 'returned');
	if (res.stdout.byteLength > 0) {
		try {
			extractVerifiedOutTar(res.stdout, returnedDir);
		} catch (tarErr) {
			if (res.exitCode === 0) throw tarErr;
		}
	}
	if (res.exitCode !== 0) {
		throw Object.assign(new Error('Transport step failed: run-remote'), {
			code: 'UI_PART_TRANSPORT_FAILED',
			transportStep: 'run-remote',
			exitCode: res.exitCode,
			stderr: redactUiPartTransportText(res.stderr)
		});
	}
	const resultPath = join(returnedDir, 'result.json');
	requireTransport(existsSync(resultPath), 'Missing returned result');
	const proof = JSON.parse(readFileSync(resultPath, 'utf8')) as Record<string, unknown>;
	verifyUiPartReturnedProof(plan.manifest, proof);
	return { ok: true, proof, pushedPlan };
}
