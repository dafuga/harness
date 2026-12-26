// @harness-uid u_r7qgepnoax
import type {
	CommonTicket,
	LandingGit,
	LandingPort,
	Checkout,
	LandingTarget
} from './trackerLandPull.types';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { setInterval, clearInterval } from 'node:timers';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { LandingDecision } from '../../../services/projects-sessions/tracker-hub-sync/trackerLandingQueue.types';
import { assertPull, sameCheckout } from './trackerLandingRemoteCheck';
import { CandidateBehindBaseError, ensureLandingChecked } from './trackerLandingCheck';
import { LandingCheckFailure } from './trackerLandingFailure';

/** Prepare and verify outside the exclusive merge slot; hold the hub slot only for final merge. */
export async function trackerLandPull(
	target: LandingTarget,
	queue: LandingPort,
	git: LandingGit,
	signal: AbortSignal
) {
	const { id, pr } = target;
	let original = await git.checkout();
	if (target.direct && original.repo.toLowerCase() !== 'dafuga/harness')
		throw new ExpectedCliError('Managed direct landing is available for dafuga/harness only.');
	for (let attempt = 0; attempt < 4; attempt++) {
		const common: CommonTicket = { repo: original.repo, id, pr, ticket: randomUUID() };
		let candidate: Awaited<ReturnType<typeof prepareLanding>>;
		try {
			candidate = await prepareLanding(original, target, { common, queue, git });
		} catch (error) {
			// A terminal gate failure gets a durable receipt before the run exits;
			// Chief of Staff is paged from the hub copy, not this process.
			if (error instanceof LandingCheckFailure)
				await recordLandingFailure(queue, common, error).catch(() => {});
			if (!(error instanceof CandidateBehindBaseError)) throw error;
			original = await git.checkout();
			continue;
		}
		signal.throwIfAborted();
		const merged = await claimAndMerge(candidate, { common, queue, git, signal });
		if (merged) return merged;
		original = await git.checkout();
	}
	throw new ExpectedCliError('Default branch moved repeatedly before the landing slot opened');
}

async function recordLandingFailure(
	queue: LandingPort,
	common: CommonTicket,
	failure: LandingCheckFailure
) {
	await queue({
		...common,
		ticket: randomUUID(),
		action: 'record-failure',
		base: failure.base,
		head: failure.head,
		runnerRevision: failure.runnerRevision,
		prerequisite: failure.prerequisite,
		detail: failure.detail
	});
}

async function claimAndMerge(
	candidate: { base: string; head: string; baseBranch: string },
	ctx: { common: CommonTicket; queue: LandingPort; git: LandingGit; signal: AbortSignal }
) {
	const { common, queue, git, signal } = ctx;
	let release = true;
	const waited = await waitForTurn(() => queue({ ...common, action: 'wait' }), signal);
	const heartbeat = renewSlot(() => queue({ ...common, action: 'renew' }));
	try {
		if (waited && (await git.base(candidate.baseBranch)) !== candidate.base) return undefined;
		await heartbeat.stop();
		signal.throwIfAborted();
		if (heartbeat.lost()) throw new ExpectedCliError('Repository landing lease was interrupted');
		const approved = await queue({
			...common,
			base: candidate.base,
			head: candidate.head,
			action: 'authorize'
		});
		if (!approved.allowed) throw new ExpectedCliError(approved.reason);
		if ((await git.base(candidate.baseBranch)) !== candidate.base)
			throw new ExpectedCliError(`${candidate.baseBranch} moved after the focused check`);
		// A lost GitHub reply leaves the slot held until the merged state can be reconciled.
		release = false;
		const message = await executeMerge(candidate, common, git);
		release = true;
		return message;
	} finally {
		await heartbeat.stop();
		if (release) await queue({ ...common, action: 'release' });
	}
}

async function executeMerge(
	candidate: { base: string; head: string; baseBranch: string },
	common: CommonTicket,
	git: LandingGit
) {
	try {
		await git.merge(common.repo, common.pr, candidate.head);
	} catch {
		/* Read back the actual GitHub result before releasing the slot. */
	}
	const result = await git.pull(common.repo, common.pr);
	if (result.state !== 'MERGED' || !result.mergeCommit || result.headRefOid !== candidate.head)
		throw new ExpectedCliError(
			`Merge unconfirmed. Run tracker land ${common.id} ${common.pr} --reconcile on this computer`
		);
	await git.verifyMerged(
		result.mergeCommit.oid,
		candidate.base,
		candidate.head,
		candidate.baseBranch
	);
	return `Merged ${common.repo}#${common.pr} at ${result.mergeCommit.oid} from checked head ${candidate.head}`;
}

async function prepareLanding(
	original: Checkout,
	{ id, pr, direct }: LandingTarget,
	{ common, queue, git }: { common: CommonTicket; queue: LandingPort; git: LandingGit }
) {
	const baseBranch = await git.defaultBranch();
	assertPull(await git.pull(original.repo, pr), original, baseBranch);
	if (!sameCheckout(await git.checkout(), original))
		throw new ExpectedCliError('Checkout changed while waiting');
	const base = await git.base(baseBranch);
	const head = await git.rebase(base, original.sha, baseBranch);
	await git.publish(original.branch, original.sha, head);
	const factoryChanges = await git.factoryChanges(base, head);
	if (!direct) await ensureLandingChecked(common, { id, head, base, factoryChanges }, queue, git);
	else if (factoryChanges) await git.checkFactories(base, head);
	const checked = await git.checkout();
	if (!sameCheckout(checked, { ...original, sha: head }) || (await git.base(baseBranch)) !== base)
		throw new ExpectedCliError(`Checked candidate or ${baseBranch} moved during focused checks`);
	assertPull(await git.pull(original.repo, pr), { ...original, sha: head }, baseBranch);
	return { base, head, baseBranch };
}

async function waitForTurn(poll: () => Promise<LandingDecision>, signal: AbortSignal) {
	let waited = false;
	for (;;) {
		signal.throwIfAborted();
		const decision = await pollLandingQueue(poll, signal);
		if (decision.allowed) return waited;
		if (!decision.reason.startsWith('queued behind ')) throw new ExpectedCliError(decision.reason);
		waited = true;
		await delay(5000, undefined, { signal });
	}
}

async function pollLandingQueue(poll: () => Promise<LandingDecision>, signal: AbortSignal) {
	const deadline = Date.now() + 90_000;
	for (let backoff = 1000; ; backoff = Math.min(backoff * 2, 5000)) {
		signal.throwIfAborted();
		try {
			return await poll();
		} catch (error) {
			// A repeated wait with the same ticket cannot create another queue position.
			if (Date.now() >= deadline) throw error;
			await delay(backoff, undefined, { signal });
		}
	}
}

function renewSlot(renew: () => Promise<LandingDecision>) {
	let lost = false;
	let pending: Promise<void> | undefined;
	const timer = setInterval(() => {
		pending ??= renew()
			.then(
				(reply) => {
					if (!reply.allowed) lost = true;
				},
				() => {}
			)
			.finally(() => {
				pending = undefined;
			});
	}, 15000);
	return {
		lost: () => lost,
		async stop() {
			clearInterval(timer);
			await pending;
		}
	};
}

export async function reconcileLanding(
	{ id, pr }: { id: string; pr: number },
	queue: LandingPort,
	git: LandingGit
) {
	const { repo } = await git.checkout();
	const common = { id, pr, repo, ticket: randomUUID() };
	const { pinned, reason } = await queue({ ...common, action: 'inspect' });
	if (!pinned) throw new ExpectedCliError(reason);
	const result = await git.pull(repo, pr);
	if (result.state === 'MERGED') {
		if (!result.mergeCommit || result.headRefOid !== pinned.head)
			throw new ExpectedCliError(
				'Merged head differs from the checked candidate. Chief of Staff must reconcile the repository.'
			);
		const baseBranch = await git.defaultBranch();
		await git.verifyMerged(result.mergeCommit.oid, pinned.base, pinned.head, baseBranch);
	} else if (result.state === 'OPEN' && result.headRefOid === pinned.head) {
		throw new ExpectedCliError(
			'Merge outcome is unresolved. Wait for GitHub or close this PR to fence the old merge request.'
		);
	}
	const released = await queue({ ...common, ticket: pinned.ticket, action: 'release' });
	if (!released.allowed) throw new ExpectedCliError(released.reason);
	return 'Reconciled ' + repo + '#' + pr + ' and released the landing slot';
}
