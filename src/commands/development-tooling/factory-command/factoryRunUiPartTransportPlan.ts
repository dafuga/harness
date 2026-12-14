// Fixed argv plan, isolated local staging and stage disposal for the
// primary -> remote render host UI part transport. No process is spawned here.
import { randomBytes } from 'node:crypto';
import {
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, resolve, join, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { resolveUiPartTransportHost } from './factoryRunUiPartHost';
import {
	requireUiPartTransport,
	uiPartTransportQuoted,
	uiPartTransportSha256,
	verifyUiPartProof,
	UI_PART_DEFAULT_REMOTE_REPO_DIR,
	UI_PART_REMOTE_RUNNER,
	UI_PART_REMOTE_STAGE_ROOT
} from './factoryRunUiPartTransport';
import type {
	UiPartTransportInput,
	UiPartTransportManifest,
	UiPartTransportPlan,
	UiPartTransportStep
} from './factoryRunUiPartTransport.types';

const quoted = uiPartTransportQuoted;
const sha256 = uiPartTransportSha256;
const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;

export const UI_PART_DEFAULT_PLAN_BARE_REPO_DIR = `${UI_PART_REMOTE_STAGE_ROOT}/plans.git`;

const REMOTE_STAGE_RUN_RE =
	/^\.cache\/harness-ui-part-transport\/part-[a-f0-9]{12}(?:-[a-f0-9]{8,32})?$/;

const PLAN_BARE_REPO_RE = /^\.cache\/harness-ui-part-transport\/[A-Za-z0-9][\w.-]*\.git$/;

/** Validate a dedicated bare repo path under our own transport cache folder. */
export function checkUiPartPlanBareRepoDir(value: string): string {
	requireTransport(
		typeof value === 'string' && !value.includes('..') && PLAN_BARE_REPO_RE.test(value),
		'Plan bare repo dir refused'
	);
	return value;
}

/** Strictly validate a single per-run remote stage path; refuses empty, parent, traversal, or odd names. */
export function assertSafeRemoteStagePath(stage: string): string {
	requireTransport(
		typeof stage === 'string' &&
			stage.length > 0 &&
			!stage.startsWith('/') &&
			!stage.includes('..') &&
			!stage.includes('\0') &&
			REMOTE_STAGE_RUN_RE.test(stage),
		'Remote stage path refused'
	);
	return stage;
}

/** Build a cleanup command that only ever deletes one validated per-run stage directory. */
export function buildSafeRemoteCleanupCommand(
	stage: string,
	remoteRepoDir: string,
	planRef: string
): string {
	const safeStage = assertSafeRemoteStagePath(stage);
	const safeRepo = PLAN_BARE_REPO_RE.test(remoteRepoDir)
		? checkUiPartPlanBareRepoDir(remoteRepoDir)
		: checkUiPartTransportRepoDir(remoteRepoDir);
	requireTransport(
		/^refs\/harness\/ui-plans\/part-[a-f0-9]{12}(?:-[a-f0-9]{8,32})?$/.test(planRef),
		'Remote plan ref refused'
	);
	const homeStage = `"$HOME/${safeStage}"`;
	return (
		`(git -C "$HOME/${safeRepo}" -c core.hooksPath=/dev/null show-ref --verify --quiet ${quoted(planRef)}` +
		` && git -C "$HOME/${safeRepo}" -c core.hooksPath=/dev/null update-ref -d ${quoted(planRef)} || true)` +
		` && case ${homeStage} in "$HOME/.cache/harness-ui-part-transport/part-"*)` +
		` [ ! -L ${homeStage} ] && rm -rf -- ${homeStage} ;; *) exit 6 ;; esac`
	);
}

const hostWork = (host: string, command: string[]) => [
	'tracker',
	'host-work',
	'ssh',
	host,
	'--',
	...command
];
const sshFor = (host: string, sshConfig?: string) => [
	'ssh',
	...(sshConfig ? ['-F', sshConfig, '-o', 'StrictHostKeyChecking=yes'] : []),
	'-o',
	'BatchMode=yes',
	'-o',
	'ConnectTimeout=5',
	host
];
const scpFor = (sshConfig?: string) => [
	'scp',
	...(sshConfig ? ['-F', sshConfig, '-o', 'StrictHostKeyChecking=yes'] : []),
	'-o',
	'BatchMode=yes',
	'-o',
	'ConnectTimeout=5'
];
const sshCmdString = (sshConfig?: string) =>
	sshConfig
		? `ssh -F ${quoted(sshConfig)} -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=5`
		: 'ssh -o BatchMode=yes -o ConnectTimeout=5';
const wrapRemoteCmd = (cmd: string, runAsUser?: string) =>
	runAsUser ? `/usr/sbin/runuser -u ${runAsUser} -- /bin/bash -c ${quoted(cmd)}` : cmd;

/** Build the fixed argv sequence. Pure: validates tokens, spawns nothing. */
export function buildUiPartTransportPlan(
	input: UiPartTransportInput,
	options: {
		stageDir: string;
		host?: string;
		sshConfig?: string;
		runAsUser?: string;
		localRepoRoot?: string;
		remoteRepoDir?: string;
		planBareRepoDir?: string;
		commandCommit?: string;
		attemptId?: string;
	}
): UiPartTransportPlan {
	const host = options.host ?? resolveUiPartTransportHost();
	const ssh = sshFor(host, options.sshConfig);
	const scp = scpFor(options.sshConfig);
	const manifest = verifyUiPartProof(input, { host });
	const stageDir = checkUiPartTransportStageDir(options.stageDir);
	const localRepoRoot = checkUiPartTransportLocalRepoRoot(options.localRepoRoot ?? process.cwd());
	const remoteRepoDir = checkUiPartTransportRepoDir(
		options.remoteRepoDir ?? UI_PART_DEFAULT_REMOTE_REPO_DIR
	);
	const planBareRepoDir = options.planBareRepoDir
		? checkUiPartPlanBareRepoDir(options.planBareRepoDir)
		: options.runAsUser
			? UI_PART_DEFAULT_PLAN_BARE_REPO_DIR
			: undefined;
	const planRepoDir = planBareRepoDir ?? remoteRepoDir;
	const commandCommit =
		options.commandCommit !== undefined
			? checkUiPartCommandCommit(options.commandCommit)
			: undefined;
	const attemptId =
		options.attemptId !== undefined ? checkUiPartAttemptId(options.attemptId) : undefined;
	const stage = assertSafeRemoteStagePath(
		`${UI_PART_REMOTE_STAGE_ROOT}/${attemptId ? `${manifest.runId}-${attemptId}` : manifest.runId}`
	);
	const homeStage = `"$HOME/${stage}"`;
	const planRef = `refs/harness/ui-plans/${attemptId ? `${manifest.runId}-${attemptId}` : manifest.runId}`;
	const planCheck = planBareRepoDir
		? `(if [ ! -d "$HOME/${planRepoDir}" ]; then mkdir -p "$(dirname "$HOME/${planRepoDir}")" && git init --bare --quiet "$HOME/${planRepoDir}"; fi && GIT_ALTERNATE_OBJECT_DIRECTORIES="$HOME/${planRepoDir}/objects" git -C "$HOME/${remoteRepoDir}" cat-file -e ${quoted(manifest.planCommit)}^{commit} 2>/dev/null && git -C "$HOME/${planRepoDir}" -c core.hooksPath=/dev/null update-ref ${quoted(planRef)} ${quoted(manifest.planCommit)} 2>/dev/null || true; GIT_ALTERNATE_OBJECT_DIRECTORIES="$HOME/${planRepoDir}/objects" git -C "$HOME/${remoteRepoDir}" cat-file -e ${quoted(manifest.planCommit)}^{commit} 2>/dev/null && echo HARNESS_PLAN_COMMIT_PRESENT=1 || echo HARNESS_PLAN_COMMIT_PRESENT=0)`
		: `(git -C "$HOME/${remoteRepoDir}" cat-file -e ${quoted(manifest.planCommit)}^{commit} 2>/dev/null && git -C "$HOME/${remoteRepoDir}" -c core.hooksPath=/dev/null update-ref ${quoted(planRef)} ${quoted(manifest.planCommit)} && echo HARNESS_PLAN_COMMIT_PRESENT=1 || echo HARNESS_PLAN_COMMIT_PRESENT=0)`;
	const mkdirCmd = commandCommit
		? `remote_head=$(git -C "$HOME/${remoteRepoDir}" rev-parse HEAD) && [ "$remote_head" = ${quoted(commandCommit)} ] || { echo "Command commit mismatch: local=${commandCommit} remote=$remote_head" >&2; exit 2; }; mkdir -p ${homeStage} && ${planCheck}`
		: `mkdir -p ${homeStage} && ${planCheck}`;
	const bareInitPrefix = planBareRepoDir
		? `sh -c 'repo="$1"; if [ ! -d "$repo" ]; then mkdir -p "$(dirname "$repo")" && git init --bare --quiet "$repo"; fi; exec git -c core.hooksPath=/dev/null receive-pack "$repo"' --`
		: 'git -c core.hooksPath=/dev/null receive-pack';
	const receivePack = options.runAsUser
		? `/usr/sbin/runuser -u ${options.runAsUser} -- ${bareInitPrefix}`
		: bareInitPrefix;
	const pushTarget = options.runAsUser
		? `${host}:/home/${options.runAsUser}/${planRepoDir}`
		: `${host}:${planRepoDir}`;
	const pushPlan = [
		'git',
		'-C',
		localRepoRoot,
		'-c',
		'core.hooksPath=/dev/null',
		'-c',
		`core.sshCommand=${sshCmdString(options.sshConfig)}`,
		'push',
		'--no-verify',
		`--receive-pack=${receivePack}`,
		'--',
		pushTarget,
		`${manifest.planCommit}:${planRef}`
	];
	const remotePath = options.runAsUser
		? '$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:$PATH'
		: '$HOME/.bun/bin:/opt/homebrew/bin:$PATH';
	const altObjEnv = planBareRepoDir
		? `GIT_ALTERNATE_OBJECT_DIRECTORIES="$HOME/${planRepoDir}/objects" `
		: '';
	const remoteRun =
		`cd "$HOME/${remoteRepoDir}" && export PATH="${remotePath}" && ${altObjEnv}bun ${quoted(UI_PART_REMOTE_RUNNER)}` +
		` --stage ${homeStage} --plan-commit ${quoted(manifest.planCommit)}` +
		` --part ${quoted(manifest.part)} --target ${quoted(manifest.target)}` +
		(attemptId ? ` --attempt-id ${quoted(attemptId)}` : '');
	const cleanup = buildSafeRemoteCleanupCommand(stage, planRepoDir, planRef);
	const pushBundleStep: UiPartTransportStep = options.runAsUser
		? {
				id: 'push-bundle',
				argv: hostWork(host, [...ssh, wrapRemoteCmd('echo "Refused: use single-ssh for runAsUser" >&2; exit 6', options.runAsUser)])
			}
		: {
				id: 'push-bundle',
				argv: hostWork(host, [
					...scp,
					join(stageDir, 'bundle.json'),
					join(stageDir, 'manifest.json'),
					join(stageDir, 'request.json'),
					join(stageDir, 'transfer.json'),
					`${host}:${stage}/`
				])
			};
	const fetchResultStep: UiPartTransportStep = options.runAsUser
		? {
				id: 'fetch-result',
				argv: hostWork(host, [...ssh, wrapRemoteCmd('echo "Refused: use single-ssh for runAsUser" >&2; exit 6', options.runAsUser)])
			}
		: {
				id: 'fetch-result',
				argv: hostWork(host, [
					'rsync',
					'-rt',
					'-e',
					sshCmdString(options.sshConfig),
					`${host}:${stage}/out/`,
					join(stageDir, 'returned') + sep
				])
			};
	const steps: UiPartTransportStep[] = [
		{ id: 'mkdir-remote', argv: hostWork(host, [...ssh, wrapRemoteCmd(mkdirCmd, options.runAsUser)]) },
		{ id: 'push-plan-commit', argv: hostWork(host, pushPlan) },
		pushBundleStep,
		{ id: 'run-remote', argv: hostWork(host, [...ssh, wrapRemoteCmd(remoteRun, options.runAsUser)]) },
		fetchResultStep,
		{ id: 'cleanup-remote', argv: hostWork(host, [...ssh, wrapRemoteCmd(cleanup, options.runAsUser)]) }
	];
	return { manifest, stageDir, localRepoRoot, remoteRepoDir, steps };
}

function writeStaged(stageDir: string, name: string, text: string): { bytes: number; sha256: string } {
	const buf = Buffer.from(text, 'utf8');
	const digest = sha256(buf);
	writeFileSync(join(stageDir, name), buf, { flag: 'wx', mode: 0o600 });
	const actual = readFileSync(join(stageDir, name));
	requireTransport(
		actual.byteLength === buf.byteLength && sha256(actual) === digest,
		'Staged digest mismatch'
	);
	return { bytes: buf.byteLength, sha256: digest };
}

/** Stage bundle+manifest+request under an isolated local temp root. */
export function stageUiPartBundle(
	input: UiPartTransportInput,
	options: {
		stageDir?: string;
		host?: string;
		sshConfig?: string;
		runAsUser?: string;
		localRepoRoot?: string;
		remoteRepoDir?: string;
		planBareRepoDir?: string;
		commandCommit?: string;
		attemptId?: string;
	} = {}
): { stageDir: string; manifest: UiPartTransportManifest; plan: UiPartTransportPlan } {
	const manifest = verifyUiPartProof(input, options.host ? { host: options.host } : undefined);
	const stageDir = options.stageDir
		? checkUiPartTransportStageDir(options.stageDir)
		: checkUiPartTransportStageDir(mkdtempSync(join(tmpdir(), 'harness-ui-part-transport-')));
	if (options.stageDir) {
		requireTransport(!existsSync(stageDir), 'Stage dir already exists');
		mkdirSync(stageDir);
	}
	const stats = lstatSync(stageDir);
	requireTransport(stats.isDirectory() && !stats.isSymbolicLink(), 'Stage dir is unsafe');
	const bundleMeta = writeStaged(stageDir, 'bundle.json', input['ui-part-code']);
	const manifestMeta = writeStaged(stageDir, 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
	const request: Record<string, unknown> = {
		part: input.part,
		target: input.target,
		planCommit: input.planCommit,
		planSha256: input.planSha256,
		...(input.planPath !== undefined ? { planPath: input.planPath } : {}),
		...(input.uiTheme !== undefined ? { uiTheme: input.uiTheme } : {}),
		'prepared-targets': input['prepared-targets'],
		'judge-rows': input['judge-rows'],
		'ui-part-code': input['ui-part-code'],
		'module-test-result': input['module-test-result'],
		...(input.visualFixture !== undefined ? { visualFixture: input.visualFixture } : {}),
		...(input.state !== undefined ? { state: input.state } : {}),
		...(input.stateBatch !== undefined ? { stateBatch: input.stateBatch } : {}),
		...(input.filterRules !== undefined ? { filterRules: input.filterRules } : {}),
		...(input.projectId !== undefined ? { projectId: input.projectId } : {})
	};
	const requestMeta = writeStaged(stageDir, 'request.json', JSON.stringify(request, null, 2) + '\n');
	writeStaged(
		stageDir,
		'transfer.json',
		JSON.stringify(
			{
				version: 1,
				files: {
					'bundle.json': bundleMeta,
					'manifest.json': manifestMeta,
					'request.json': requestMeta
				}
			},
			null,
			2
		) + '\n'
	);
	mkdirSync(join(stageDir, 'returned'));
	const plan = buildUiPartTransportPlan(input, {
		stageDir,
		host: options.host,
		sshConfig: options.sshConfig,
		runAsUser: options.runAsUser,
		localRepoRoot: options.localRepoRoot,
		remoteRepoDir: options.remoteRepoDir,
		planBareRepoDir: options.planBareRepoDir,
		commandCommit: options.commandCommit,
		attemptId: options.attemptId ?? randomBytes(6).toString('hex')
	});
	requireTransport(isDeepStrictEqual(plan.manifest, manifest), 'Plan manifest drift');
	return { stageDir, manifest, plan };
}

/** Remove only the exact isolated stage dir created for this transport. */
export function disposeUiPartStage(stageDir: string): void {
	const resolved = checkUiPartTransportStageDir(stageDir);
	const stats = lstatSync(resolved, { throwIfNoEntry: false });
	requireTransport(
		Boolean(stats) && stats!.isDirectory() && !stats!.isSymbolicLink(),
		'Stage dir unsafe'
	);
	rmSync(resolved, { recursive: true, force: false });
}

export function checkUiPartTransportStageDir(stageDir: string): string {
	requireTransport(
		typeof stageDir === 'string' && stageDir.startsWith(sep),
		'Stage dir must be absolute'
	);
	const controls = [...stageDir].some((ch) => {
		const n = ch.charCodeAt(0);
		return n < 32 || n === 127;
	});
	requireTransport(!controls, 'Stage dir has control characters');
	const resolved = resolve(stageDir);
	requireTransport(resolved.split(sep).length >= 3, 'Stage dir too shallow');
	requireTransport(
		basename(resolved).startsWith('harness-ui-part-transport-'),
		'Stage dir name refused'
	);
	return resolved;
}

export function checkUiPartTransportLocalRepoRoot(repoRoot: string): string {
	requireTransport(
		typeof repoRoot === 'string' && repoRoot.startsWith(sep),
		'Local repo root must be absolute'
	);
	const controls = [...repoRoot].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127);
	requireTransport(!controls, 'Local repo root has control characters');
	const resolved = resolve(repoRoot);
	requireTransport(resolved !== sep, 'Local repo root too shallow');
	return resolved;
}

function checkUiPartAttemptId(attemptId: string): string {
	requireTransport(
		typeof attemptId === 'string' && /^[a-f0-9]{8,32}$/.test(attemptId),
		'Attempt id refused'
	);
	return attemptId;
}

export function checkUiPartCommandCommit(value: string): string {
	requireTransport(
		typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value),
		'Invalid command commit'
	);
	return value;
}

export function checkUiPartTransportRepoDir(value: string): string {
	const valid = /^[A-Za-z0-9][\w.-]*(?:\/[A-Za-z0-9][\w.-]*)*$/;
	requireTransport(
		valid.test(value) && !value.split('/').includes('..'),
		'Remote repo dir refused'
	);
	return value;
}
