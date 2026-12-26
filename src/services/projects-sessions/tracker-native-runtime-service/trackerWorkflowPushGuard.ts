// @harness-uid u_bl6xl2h4a3
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
	TrackerCapabilityTaskLike,
	TrackerWorkerCapabilityProfile
} from './trackerWorkerCapabilities.types';
import {
	probeRepositoryWorkflowPush,
	type TrustedWorkflowPushMap,
	type WorkflowPushAuthEntry,
	type WorkflowPushProbeOptions,
	type WorkflowPushProbeResult
} from './trackerWorkflowPushProbe';

const exec = promisify(execFile);
const githubRepoMention =
	/(?:https:\/\/github\.com\/|\brepo(?:sitory)?\s*[:=]\s*)([a-z0-9][a-z0-9._-]*\/[a-z0-9._-]+)/i;

/** @pure True when a repository-relative path modifies a GitHub Actions workflow file. */
export function isWorkflowFilePath(path: string): boolean {
	const normalized = path.trim().replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
	return normalized === '.github/workflows' || normalized.startsWith('.github/workflows/');
}

/** @pure Filter a list of changed paths down to GitHub Actions workflow files. */
export function workflowFilesInPaths(paths: readonly string[]): string[] {
	return [...new Set(paths.filter(isWorkflowFilePath))];
}

/** @pure Extract an explicit `owner/repo` slug from item text, if present. */
export function explicitGithubRepoInItem(item: TrackerCapabilityTaskLike): string | undefined {
	const text = [item.title, item.submittedTitle, item.brief, item.notes].filter(Boolean).join('\n');
	const match = githubRepoMention.exec(text)?.[1];
	return match?.replace(/\.git$/i, '').toLowerCase();
}

/** Build the actionable Chief of Staff alert when workflow-file push authorization is absent or unknown. */
export function workflowPushAlertReason(
	owner: string,
	node: string,
	profileLabel: string,
	entry: WorkflowPushAuthEntry
): string {
	const stateText =
		entry.state === 'denied'
			? `denied (${entry.detail ?? 'push identity lacks workflows:write authorization'})`
			: `unknown (${entry.detail ?? 'trusted capability metadata is missing or unverified'})`;
	return (
		`Preflight blocked dispatch on ${node} (${profileLabel}) due to missing capability: ` +
		`GitHub workflow-file push authorization for ${entry.repo} as ${entry.identity} (${stateText}). ` +
		`Workflow-file work is held before launch; source-only changes on this host are unaffected. ` +
		`Next: route to an eligible runner advertising verified workflowPush authorization for ${entry.repo} ` +
		`or hand off to ${owner}. Do not broaden credentials or run a test push to probe authorization.`
	);
}

function resolveWorkflowPushEntry(
	probe: WorkflowPushProbeResult,
	item: TrackerCapabilityTaskLike & { project?: string | null; agent?: string | null }
): WorkflowPushAuthEntry {
	const project = (item.project ?? item.agent)?.toLowerCase();
	const repo =
		explicitGithubRepoInItem(item) ?? (project ? probe.projectRepos[project] : undefined);
	if (repo && probe.repositories[repo]) return probe.repositories[repo];
	return {
		repo: repo ?? project ?? 'unknown-repository',
		identity: 'unknown',
		state: 'unknown',
		source: 'unverified',
		detail: 'no trusted workflow-file push capability metadata for this repository on this runner'
	};
}

/** Build the capability profile patch for `preflightTrackerCapabilities` using the probed repository verdict. */
export function workflowPushProfilePatch(
	probe: WorkflowPushProbeResult,
	item: TrackerCapabilityTaskLike & { project?: string | null; agent?: string | null },
	capabilityId: string,
	base?: TrackerWorkerCapabilityProfile
): TrackerWorkerCapabilityProfile {
	const entry = resolveWorkflowPushEntry(probe, item);
	const kept = (base?.hostCapabilities ?? []).filter((id) => id !== capabilityId);
	return {
		...base,
		hostCapabilities: entry.state === 'authorized' ? [...kept, capabilityId] : kept,
		workflowPushAuth: entry
	};
}

/** Enrich capacity projects with probed `owner/repo` and build the fleet `workflowPush` map. */
export function workflowPushCapacityFields(
	probe: WorkflowPushProbeResult,
	projects: Record<string, { freePct: number; freeGB: number; repo?: string }>
): {
	projects: Record<string, { freePct: number; freeGB: number; repo?: string }>;
	workflowPush?: Record<string, { state: WorkflowPushAuthEntry['state']; identity: string }>;
} {
	const enriched: Record<string, { freePct: number; freeGB: number; repo?: string }> = {};
	for (const [project, disk] of Object.entries(projects)) {
		const repo = probe.projectRepos[project.toLowerCase()];
		enriched[project] = repo ? { ...disk, repo } : disk;
	}
	const entries = Object.entries(probe.repositories);
	if (!entries.length) return { projects: enriched };
	const workflowPush: Record<string, { state: WorkflowPushAuthEntry['state']; identity: string }> =
		{};
	for (const [repo, entry] of entries)
		workflowPush[repo] = { state: entry.state, identity: entry.identity };
	return { projects: enriched, workflowPush };
}

export interface WorkflowEditPushGuardInput {
	readonly cwd: string;
	readonly base?: string;
	readonly head?: string;
	readonly files?: readonly string[];
	readonly trustedMetadata?: TrustedWorkflowPushMap;
	readonly probeOptions?: WorkflowPushProbeOptions;
	readonly probe?: (cwd: string) => Promise<WorkflowPushAuthEntry | undefined>;
}

export type WorkflowEditPushGuardResult =
	| {
			readonly allowed: true;
			readonly files: readonly string[];
			readonly entry?: WorkflowPushAuthEntry;
	  }
	| {
			readonly allowed: false;
			readonly files: readonly string[];
			readonly entry: WorkflowPushAuthEntry;
			readonly reason: string;
	  };

function capacityProjectRepo(
	projects: Record<string, { repo?: string } | unknown> | undefined,
	project?: string
): string | undefined {
	const entry = project ? projects?.[project] : undefined;
	if (!entry || typeof entry !== 'object' || !('repo' in entry)) return undefined;
	return typeof entry.repo === 'string' ? entry.repo.toLowerCase() : undefined;
}

function resolveTargetWorkflowRepo(
	projects: Record<string, { repo?: string } | unknown> | undefined,
	req: { project?: string; workflowRepo?: string }
): string | undefined {
	const projectRepo = capacityProjectRepo(projects, req.project);
	if (req.workflowRepo && projectRepo && req.workflowRepo !== projectRepo) return undefined;
	return req.workflowRepo ?? projectRepo;
}

/** @pure Check whether a runner's advertised fleet capacity authorizes workflow-file push for the exact target repo. */
export function workflowPushCapacityAuthorized(
	capacity:
		| {
				projects: Record<string, { repo?: string } | unknown>;
				capabilities?: {
					workflowPush?: Record<
						string,
						{ state: WorkflowPushAuthEntry['state']; identity: string }
					>;
				};
		  }
		| null
		| undefined,
	req: { project?: string; requiresWorkflowPush?: boolean; workflowRepo?: string }
): boolean {
	if (!req.requiresWorkflowPush) return true;
	const repo = resolveTargetWorkflowRepo(capacity?.projects, req);
	if (!repo) return false;
	return capacity?.capabilities?.workflowPush?.[repo]?.state === 'authorized';
}

async function changedFilesInRange(cwd: string, base: string, head: string): Promise<string[]> {
	const { stdout } = await exec('git', ['-C', cwd, 'diff', '--name-only', base, head], {
		encoding: 'utf8',
		timeout: 15_000,
		maxBuffer: 2 * 1024 * 1024
	});
	return stdout
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
}

/**
 * Post-launch pre-push guard: when commits or edited paths touch `.github/workflows/`,
 * verify read-only push authorization for the exact repository and push identity BEFORE pushing.
 */
export async function guardWorkflowEditsBeforePush(
	input: WorkflowEditPushGuardInput
): Promise<WorkflowEditPushGuardResult> {
	const paths =
		input.files ??
		(input.base && input.head ? await changedFilesInRange(input.cwd, input.base, input.head) : []);
	const files = workflowFilesInPaths(paths);
	if (!files.length) return { allowed: true, files: [] };
	const entry = input.probe
		? await input.probe(input.cwd)
		: await probeRepositoryWorkflowPush(input.cwd, {
				...input.probeOptions,
				...(input.trustedMetadata ? { trustedMetadata: input.trustedMetadata } : {})
			});
	if (!entry) return { allowed: true, files };
	if (entry.state === 'authorized') return { allowed: true, files, entry };
	const detail = entry.detail ? ` (${entry.detail})` : '';
	const reason =
		`Blocked push of workflow file(s) [${files.join(', ')}] to ${entry.repo}: ` +
		`push identity ${entry.identity} is ${entry.state}${detail}. ` +
		`Hand off the branch to an authorized runner or Chief of Staff before pushing; ` +
		`do not broaden credentials or run a test push.`;
	return { allowed: false, files, entry, reason };
}
