// @harness-uid u_w6hz3mt5ra
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';
import type {
	PublishGit,
	Published,
	PublishRequest,
	PublishToGitSettings,
	QuietGit
} from './publishToGit.types';

const schema = z.strictObject({ allow: z.array(z.enum(['topic', 'plan', 'build'])).min(1) });
const topic = /^(?!HEAD$|refs\/)\w[\w./-]*$/;
const buildBranch = /^build\/\w[\w./-]*$/;
/** Never pushed, whatever `allow` says: landing has its own pushes. */
const protectedBranch = /^(main|master|hub-finish-batch)$/i;
const planRef = /^refs\/harness\/build-plans\/([a-f0-9]{40}|[a-f0-9]{64})$/;
/** Published design and plan names embed the exact commit, independent of HEAD. */
const designBranch = /^design\/.+-([a-f0-9]{40}|[a-f0-9]{64})$/;

function refuse(code: 'E_BAD_ACTION_REQUEST' | 'E_GIT_PUSH_FAILED', message: string): never {
	throw Object.assign(new Error(`${code}: ${message}`), { code });
}

/** Git's own message can carry the remote address, so it is never passed on. */
function quiet(git: PublishGit): QuietGit {
	return async (...args: string[]) => {
		try {
			return (await git(args)).trimEnd();
		} catch {
			return refuse('E_GIT_PUSH_FAILED', 'Could not resolve, push or verify the requested Git ref');
		}
	};
}

function isAllowedBranch(branch: string, allow: PublishToGitSettings['allow']): boolean {
	if (protectedBranch.test(branch)) return false;
	return (
		(allow.includes('topic') && topic.test(branch)) ||
		(allow.includes('build') && buildBranch.test(branch))
	);
}

async function target(git: QuietGit, ref: string, allow: PublishToGitSettings['allow']) {
	const branch = ref.replace(/^refs\/heads\//, '');
	const plan = planRef.exec(ref);
	const allowed = plan ? allow.includes('plan') : isAllowedBranch(branch, allow);
	if (!allowed) refuse('E_BAD_ACTION_REQUEST', 'Expected an allowed branch or pinned plan');
	const dest = plan ? ref : 'refs/heads/' + branch;
	await git('check-ref-format', dest);
	const pin = plan?.[1] ?? designBranch.exec(branch)?.[1];
	const sha = pin
		? await git('rev-parse', '--verify', pin + '^{commit}')
		: await git('show-ref', '--verify', '--hash', dest);
	if (pin && pin !== sha) refuse('E_BAD_ACTION_REQUEST', 'Invalid commit pin');
	return { dest, sha };
}

async function checkRemote(git: QuietGit, remote: unknown): Promise<string> {
	if (typeof remote !== 'string' || !/^\w[\w.-]*$/.test(remote))
		return refuse('E_BAD_ACTION_REQUEST', 'Expected a configured Git remote name');
	const urls = await git('remote', 'get-url', '--push', '--all', remote);
	if (!urls || urls.includes('\n') || urls !== (await git('remote', 'get-url', remote)))
		refuse('E_BAD_ACTION_REQUEST', 'Expected a single matching push and readback endpoint');
	return remote;
}

/** Push one exact commit to one ref and prove the remote holds it. */
export function publishToGit(settings: PublishToGitSettings) {
	const { allow } = moduleSettings('publish-to-git', schema, settings);
	return async (run: PublishGit, request: PublishRequest): Promise<Published> => {
		const git = quiet(run);
		const { ref, expectedCommit } = request;
		const { dest, sha } = await target(git, ref, allow);
		if (expectedCommit !== undefined && expectedCommit !== sha)
			refuse('E_GIT_PUSH_FAILED', 'Build branch changed before push');
		const remote = await checkRemote(git, request.remote);
		// A thin pack takes 15 s or more to prepare here; a whole one takes 1 to 2 s.
		const flags = ['--porcelain', '--no-thin', '--no-follow-tags', '--recurse-submodules=no'];
		const result = await git('push', ...flags, '--', remote, sha + ':' + dest);
		const updated = /^[ *]\t/m.test(result); // New ref or fast-forward, never '=' (no-op).
		if (!updated || (await git('ls-remote', '--refs', '--', remote, dest)) !== sha + '\t' + dest)
			refuse('E_GIT_PUSH_FAILED', 'No verified update to the requested Git ref');
		return { ref, dest, sha };
	};
}
