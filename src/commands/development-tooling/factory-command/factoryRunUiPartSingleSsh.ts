// Single-SSH UI part transport: holds one tracker host-work lease for the
// entire try (/bin/bash, required HEAD parity check, plain mkdir + own-folder
// and own-ref EXIT/HUP/TERM cleanup, own-child termination, stdin/stdout tar
// with byte+sha256 + safe-entry validation before extract).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { resolveUiPartTransportHost } from './factoryRunUiPartHost';
import {
	requireUiPartTransport,
	uiPartTransportFail,
	uiPartTransportQuoted,
	uiPartTransportSha256,
	UI_PART_REMOTE_RUNNER,
	UI_PART_REMOTE_STAGE_ROOT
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
	remoteScript: string;
	pushArgv: string[];
};

function extractAttemptId(plan: UiPartTransportPlan): string | undefined {
	const runCmd = plan.steps.find((s) => s.id === 'run-remote')?.argv.at(-1) ?? '';
	const m = /--attempt-id '([a-f0-9]{8,32})'/.exec(runCmd);
	return m?.[1];
}

/** Build the single-SSH argv (/bin/bash) and tar input payload. Requires commandCommit. */
export function buildSingleSshSpec(
	plan: UiPartTransportPlan,
	options: { commandCommit: string }
): SingleSshSpec {
	const stageDir = checkUiPartTransportStageDir(plan.stageDir);
	checkUiPartTransportLocalRepoRoot(plan.localRepoRoot);
	const remoteRepoDir = checkUiPartTransportRepoDir(plan.remoteRepoDir);
	const commandCommit = checkUiPartCommandCommit(options?.commandCommit);
	const attemptId = extractAttemptId(plan);
	const suffix = attemptId ? `${plan.manifest.runId}-${attemptId}` : plan.manifest.runId;
	const stage = `${UI_PART_REMOTE_STAGE_ROOT}/${suffix}`;
	requireTransport(STAGE_RE.test(stage), 'Remote stage path refused');
	const planRef = `refs/harness/ui-plans/${suffix}`;

	const inTarPath = join(stageDir, 'in.tar');
	execFileSync('tar', [
		'-cf',
		inTarPath,
		'-C',
		stageDir,
		'bundle.json',
		'manifest.json',
		'request.json',
		'transfer.json'
	]);
	const inTarBuf = readFileSync(inTarPath);
	const inTarBytes = inTarBuf.byteLength;
	const inTarSha256 = sha256(inTarBuf);

	const homeStage = `"$HOME/${stage}"`;
	const homeRepo = `"$HOME/${remoteRepoDir}"`;
	const runArgs =
		`--stage ${homeStage} --plan-commit ${quoted(plan.manifest.planCommit)}` +
		` --part ${quoted(plan.manifest.part)} --target ${quoted(plan.manifest.target)}` +
		(attemptId ? ` --attempt-id ${quoted(attemptId)}` : '');

	const remoteScript = [
		`set -u`,
		`STAGE_PARENT="$HOME/${UI_PART_REMOTE_STAGE_ROOT}"`,
		`STAGE_DIR=${homeStage}`,
		`REPO_DIR=${homeRepo}`,
		`PLAN_REF=${quoted(planRef)}`,
		`OWN_STAGE=0`,
		`OWN_REF=0`,
		`CHILD_PID=""`,
		`CLEANED=0`,
		`cleanup() {`,
		`  [ "$CLEANED" = "1" ] && return 0`,
		`  CLEANED=1`,
		`  if [ -n "$CHILD_PID" ]; then`,
		`    kill -TERM -- "-$CHILD_PID" 2>/dev/null || true`,
		`    kill -TERM "$CHILD_PID" 2>/dev/null || true`,
		`    sleep 0.2`,
		`    kill -KILL -- "-$CHILD_PID" 2>/dev/null || true`,
		`    kill -KILL "$CHILD_PID" 2>/dev/null || true`,
		`    wait "$CHILD_PID" 2>/dev/null || true`,
		`  fi`,
		`  if [ "$OWN_REF" = "1" ]; then`,
		`    (git -C "$REPO_DIR" -c core.hooksPath=/dev/null show-ref --verify --quiet "$PLAN_REF" && git -C "$REPO_DIR" -c core.hooksPath=/dev/null update-ref -d "$PLAN_REF" || true) >/dev/null 2>&1`,
		`  fi`,
		`  if [ "$OWN_STAGE" = "1" ]; then`,
		`    case "$STAGE_DIR" in "$HOME/.cache/harness-ui-part-transport/part-"*) rm -rf -- "$STAGE_DIR" ;; esac`,
		`  fi`,
		`}`,
		`remote_head=$(git -C "$REPO_DIR" rev-parse HEAD 2>/dev/null || true)`,
		`[ "$remote_head" = ${quoted(commandCommit)} ] || { echo "Command commit mismatch: local=${commandCommit} remote=$remote_head" >&2; exit 2; }`,
		`if ! git -C "$REPO_DIR" cat-file -e ${quoted(plan.manifest.planCommit)}^{commit} 2>/dev/null; then`,
		`  echo "HARNESS_PLAN_COMMIT_MISSING=1" >&2; exit 42`,
		`fi`,
		`mkdir -p "$STAGE_PARENT"`,
		`if ! mkdir "$STAGE_DIR" 2>/dev/null; then`,
		`  echo "Remote stage dir already exists: $STAGE_DIR" >&2; exit 5`,
		`fi`,
		`OWN_STAGE=1`,
		`trap 'cleanup; exit 129' HUP`,
		`trap 'cleanup; exit 130' INT`,
		`trap 'cleanup; exit 143' TERM`,
		`trap cleanup EXIT`,
		`if ! git -C "$REPO_DIR" -c core.hooksPath=/dev/null show-ref --verify --quiet "$PLAN_REF"; then`,
		`  git -C "$REPO_DIR" -c core.hooksPath=/dev/null update-ref "$PLAN_REF" ${quoted(plan.manifest.planCommit)}`,
		`  OWN_REF=1`,
		`fi`,
		`cat > "$STAGE_DIR/in.tar"`,
		`got_bytes=$(wc -c < "$STAGE_DIR/in.tar" | tr -d ' ')`,
		`[ "$got_bytes" = "${inTarBytes}" ] || { echo "in.tar truncated: expected ${inTarBytes} got $got_bytes" >&2; exit 3; }`,
		`got_sha=$(shasum -a 256 "$STAGE_DIR/in.tar" | awk '{print $1}')`,
		`[ "$got_sha" = "${inTarSha256}" ] || { echo "in.tar sha256 mismatch: expected ${inTarSha256} got $got_sha" >&2; exit 4; }`,
		`tar -xf "$STAGE_DIR/in.tar" -C "$STAGE_DIR"`,
		`cd "$REPO_DIR" && export PATH="$HOME/.bun/bin:/opt/homebrew/bin:$PATH"`,
		`rc=0`,
		`set -m`,
		`bun ${quoted(UI_PART_REMOTE_RUNNER)} ${runArgs} 1>&2 &`,
		`CHILD_PID=$!`,
		`wait "$CHILD_PID" || rc=$?`,
		`CHILD_PID=""`,
		`if [ -d "$STAGE_DIR/out" ]; then`,
		`  tar -cf "$STAGE_DIR/out.tar" -C "$STAGE_DIR/out" .`,
		`  out_bytes=$(wc -c < "$STAGE_DIR/out.tar" | tr -d ' ')`,
		`  out_sha=$(shasum -a 256 "$STAGE_DIR/out.tar" | awk '{print $1}')`,
		`  printf 'HARNESS_OUT_TAR bytes=%s sha256=%s\\n' "$out_bytes" "$out_sha"`,
		`  cat "$STAGE_DIR/out.tar"`,
		`fi`,
		`exit $rc`
	].join('\n');

	const host = resolveUiPartTransportHost();
	const argv = [
		'tracker',
		'host-work',
		'ssh',
		host,
		'--',
		'ssh',
		'-o',
		'BatchMode=yes',
		'-o',
		'ConnectTimeout=5',
		host,
		`/bin/bash -c ${quoted(remoteScript)}`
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
		remoteScript,
		pushArgv: [...pushStep!.argv]
	};
}

/** Reject absolute paths, ".." traversal, symlinks, hardlinks, or non-regular entries before extraction. */
export function assertSafeTarEntries(tarPath: string): void {
	const verbose = execFileSync('tar', ['-tvf', tarPath], { encoding: 'utf8' });
	const names = execFileSync('tar', ['-tf', tarPath], { encoding: 'utf8' });
	for (const line of verbose.split('\n').filter((l) => l.trim().length > 0)) {
		const kind = line[0];
		requireTransport(
			kind === '-' || kind === 'd',
			`Returned tar entry refused (non-file/dir type "${kind}"): ${line.slice(0, 120)}`
		);
	}
	for (const rawName of names.split('\n').filter((l) => l.length > 0)) {
		const clean = rawName.replace(/^\.\//, '');
		requireTransport(!rawName.startsWith('/'), `Returned tar absolute path refused: ${rawName}`);
		requireTransport(
			!clean.split('/').some((seg) => seg === '..'),
			`Returned tar traversal path refused: ${rawName}`
		);
	}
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
	assertSafeTarEntries(outTarPath);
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
	options: { commandCommit: string; env?: Record<string, string | undefined> }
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
