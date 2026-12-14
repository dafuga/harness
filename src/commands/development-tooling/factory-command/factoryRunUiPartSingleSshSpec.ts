import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NEUTRAL_TEST_UI_PART_HOST, resolveUiPartTransportHost } from './factoryRunUiPartHost';
import { buildRemoteHostIdentityGuardLines } from './factoryRunRemoteBuildHostSafety';
import type { SingleSshSpec } from './factoryRunUiPartSingleSsh.types';
import {
	requireUiPartTransport,
	uiPartTransportQuoted,
	uiPartTransportSha256,
	UI_PART_REMOTE_RUNNER,
	UI_PART_REMOTE_STAGE_ROOT
} from './factoryRunUiPartTransport';
import type { UiPartTransportPlan } from './factoryRunUiPartTransport.types';
import {
	checkUiPartCommandCommit,
	checkUiPartPlanBareRepoDir,
	checkUiPartTransportLocalRepoRoot,
	checkUiPartTransportRepoDir,
	checkUiPartTransportStageDir,
	UI_PART_DEFAULT_PLAN_BARE_REPO_DIR
} from './factoryRunUiPartTransportPlan';

const quoted = uiPartTransportQuoted;
const sha256 = uiPartTransportSha256;
const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;
const STAGE_RE = /^\.cache\/harness-ui-part-transport\/part-[a-f0-9]{12}(?:-[a-f0-9]{8,32})?$/;

function extractAttemptId(plan: UiPartTransportPlan): string | undefined {
	const runCmd = plan.steps.find((s) => s.id === 'run-remote')?.argv.at(-1) ?? '';
	const m = /--attempt-id (?:'|'\\'')([a-f0-9]{8,32})(?:'|'\\'')/.exec(runCmd);
	return m?.[1];
}

/** Build the single-SSH argv (/bin/bash) and tar input payload. Requires commandCommit. */
export function buildSingleSshSpec(
	plan: UiPartTransportPlan,
	options: { commandCommit: string; sshConfig?: string; runAsUser?: string; planBareRepoDir?: string }
): SingleSshSpec {
	const stageDir = checkUiPartTransportStageDir(plan.stageDir);
	checkUiPartTransportLocalRepoRoot(plan.localRepoRoot);
	const remoteRepoDir = checkUiPartTransportRepoDir(plan.remoteRepoDir);
	const planBareRepoDir = options.planBareRepoDir
		? checkUiPartPlanBareRepoDir(options.planBareRepoDir)
		: options.runAsUser
			? UI_PART_DEFAULT_PLAN_BARE_REPO_DIR
			: undefined;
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
	const homePlanRepo = planBareRepoDir ? `"$HOME/${planBareRepoDir}"` : homeRepo;
	const runArgs =
		`--stage ${homeStage} --plan-commit ${quoted(plan.manifest.planCommit)}` +
		` --part ${quoted(plan.manifest.part)} --target ${quoted(plan.manifest.target)}` +
		(attemptId ? ` --attempt-id ${quoted(attemptId)}` : '');

	const host = plan.manifest.host || resolveUiPartTransportHost();
	const remoteScript = [
		`set -u`,
		...(host !== NEUTRAL_TEST_UI_PART_HOST ? buildRemoteHostIdentityGuardLines(host) : []),
		`STAGE_PARENT="$HOME/${UI_PART_REMOTE_STAGE_ROOT}"`,
		`STAGE_DIR=${homeStage}`,
		`REPO_DIR=${homeRepo}`,
		`PLAN_REPO=${homePlanRepo}`,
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
		`    (git -C "$PLAN_REPO" -c core.hooksPath=/dev/null show-ref --verify --quiet "$PLAN_REF" && git -C "$PLAN_REPO" -c core.hooksPath=/dev/null update-ref -d "$PLAN_REF" || true) >/dev/null 2>&1`,
		`  fi`,
		`  if [ "$OWN_STAGE" = "1" ]; then`,
		`    case "$STAGE_DIR" in "$HOME/.cache/harness-ui-part-transport/part-"*) [ ! -L "$STAGE_DIR" ] && rm -rf -- "$STAGE_DIR" ;; esac`,
		`  fi`,
		`}`,
		...(planBareRepoDir
			? [
					`if [ ! -d "$PLAN_REPO" ]; then mkdir -p "$(dirname "$PLAN_REPO")" && git init --bare --quiet "$PLAN_REPO"; fi`,
					`export GIT_ALTERNATE_OBJECT_DIRECTORIES="$PLAN_REPO/objects"`
				]
			: []),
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
		`if ! git -C "$PLAN_REPO" -c core.hooksPath=/dev/null show-ref --verify --quiet "$PLAN_REF"; then`,
		`  git -C "$PLAN_REPO" -c core.hooksPath=/dev/null update-ref "$PLAN_REF" ${quoted(plan.manifest.planCommit)} 2>/dev/null || true`,
		`  OWN_REF=1`,
		`fi`,
		`cat > "$STAGE_DIR/in.tar"`,
		`got_bytes=$(wc -c < "$STAGE_DIR/in.tar" | tr -d ' ')`,
		`[ "$got_bytes" = "${inTarBytes}" ] || { echo "in.tar truncated: expected ${inTarBytes} got $got_bytes" >&2; exit 3; }`,
		`got_sha=$( (command -v sha256sum >/dev/null 2>&1 && sha256sum "$STAGE_DIR/in.tar" || shasum -a 256 "$STAGE_DIR/in.tar") | awk '{print $1}')`,
		`[ "$got_sha" = "${inTarSha256}" ] || { echo "in.tar sha256 mismatch: expected ${inTarSha256} got $got_sha" >&2; exit 4; }`,
		`tar -xf "$STAGE_DIR/in.tar" -C "$STAGE_DIR"`,
		`cd "$REPO_DIR" && export PATH="$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:$PATH"`,
		`rc=0`,
		`set -m`,
		`bun ${quoted(UI_PART_REMOTE_RUNNER)} ${runArgs} 1>&2 &`,
		`CHILD_PID=$!`,
		`wait "$CHILD_PID" || rc=$?`,
		`CHILD_PID=""`,
		`if [ -d "$STAGE_DIR/out" ]; then`,
		`  tar -cf "$STAGE_DIR/out.tar" -C "$STAGE_DIR/out" .`,
		`  out_bytes=$(wc -c < "$STAGE_DIR/out.tar" | tr -d ' ')`,
		`  out_sha=$( (command -v sha256sum >/dev/null 2>&1 && sha256sum "$STAGE_DIR/out.tar" || shasum -a 256 "$STAGE_DIR/out.tar") | awk '{print $1}')`,
		`  printf 'HARNESS_OUT_TAR bytes=%s sha256=%s\\n' "$out_bytes" "$out_sha"`,
		`  cat "$STAGE_DIR/out.tar"`,
		`fi`,
		`exit $rc`
	].join('\n');

	const bashInvocation = `/bin/bash -c ${quoted(remoteScript)}`;
	const remoteInvocation = options.runAsUser
		? `/usr/sbin/runuser -u ${options.runAsUser} -- ${bashInvocation}`
		: bashInvocation;
	const argv = [
		'tracker',
		'host-work',
		'ssh',
		host,
		'--',
		'ssh',
		...(options.sshConfig ? ['-F', options.sshConfig, '-o', 'StrictHostKeyChecking=yes'] : []),
		'-o',
		'BatchMode=yes',
		'-o',
		'ConnectTimeout=5',
		host,
		remoteInvocation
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
