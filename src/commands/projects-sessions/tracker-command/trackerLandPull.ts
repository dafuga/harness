// @harness-uid u_r7qgepnoax
import type { LandingPort, Checkout } from './trackerLandPull.types';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { setInterval, clearInterval } from 'node:timers';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { LandingDecision } from '../../../services/projects-sessions/tracker-hub-sync/trackerLandingQueue.types';
import type { trackerLandingGit } from './trackerLandingGit';

/** The caller owns its checkout. Only the hub authorizes the final, non-expiring merge slot. */
export async function trackerLandPull(
	target: { id: string; pr: number },
	queue: LandingPort,
	git: ReturnType<typeof trackerLandingGit>,
	signal: AbortSignal
) {
	const { id, pr } = target;
	const original = await git.checkout();
	const common = { repo: original.repo, id, pr, ticket: randomUUID() };
	let release = true;
	await waitForTurn(() => queue({ ...common, action: 'wait' }), signal);
	const heartbeat = renewSlot(() => queue({ ...common, action: 'renew' }));
	try {
		const candidate = await prepareLanding(original, target, git);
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
		try {
			await git.merge(original.repo, pr, candidate.head);
		} catch {
			/* Read back the actual GitHub result before releasing the slot. */
		}
		const result = await git.pull(original.repo, pr);
		if (result.state !== 'MERGED' || !result.mergeCommit || result.headRefOid !== candidate.head)
			throw new ExpectedCliError(
				`Merge unconfirmed. Run tracker land ${id} ${pr} --reconcile on this computer`
			);
		await git.verifyMerged(
			result.mergeCommit.oid,
			candidate.base,
			candidate.head,
			candidate.baseBranch
		);
		release = true;
		return `Merged ${original.repo}#${pr} at ${result.mergeCommit.oid} from checked head ${candidate.head}`;
	} finally {
		await heartbeat.stop();
		if (release) await queue({ ...common, action: 'release' });
	}
}

async function prepareLanding(
	original: Awaited<ReturnType<ReturnType<typeof trackerLandingGit>['checkout']>>,
	{ id, pr }: { id: string; pr: number },
	git: ReturnType<typeof trackerLandingGit>
) {
	const baseBranch = await git.defaultBranch();
	const info = await git.pull(original.repo, pr);
	assertPull(info, original, baseBranch);
	const checkout = await git.checkout();
	if (!sameCheckout(checkout, original))
		throw new ExpectedCliError('Checkout changed while waiting');
	const base = await git.base(baseBranch);
	const head = await git.rebase(base, original.sha, baseBranch);
	await git.publish(original.branch, original.sha, head);
	await git.check(id, head, base);
	const checked = await git.checkout();
	if (!sameCheckout(checked, { ...original, sha: head }) || (await git.base(baseBranch)) !== base)
		throw new ExpectedCliError(`Checked candidate or ${baseBranch} moved during focused checks`);
	assertPull(await git.pull(original.repo, pr), { ...original, sha: head }, baseBranch);
	return { base, head, baseBranch };
}

async function waitForTurn(poll: () => Promise<LandingDecision>, signal: AbortSignal) {
	for (;;) {
		signal.throwIfAborted();
		const decision = await pollLandingQueue(poll, signal);
		if (decision.allowed) return;
		if (!decision.reason.startsWith('queued behind ')) throw new ExpectedCliError(decision.reason);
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
				// A temporary transport failure is inconclusive. Authorization checks
				// the same ticket against the hub's current lease before GitHub is called.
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

function sameCheckout(a: Checkout, b: Checkout) {
	return a.sha === b.sha && a.branch === b.branch && a.repo === b.repo;
}
function assertPull(
	pr: {
		baseRefName: string;
		state: string;
		headRefOid: string;
		headRefName: string;
		isDraft: boolean;
		closingIssuesReferences: unknown[];
	},
	checkout: Checkout,
	baseBranch: string
) {
	if (pr.isDraft)
		throw new ExpectedCliError('PR is a draft. Mark it ready for review before landing');
	if (pr.baseRefName !== baseBranch)
		throw new ExpectedCliError(`PR must target the repository default branch ${baseBranch}`);
	if (
		pr.closingIssuesReferences.length ||
		pr.state !== 'OPEN' ||
		pr.headRefOid !== checkout.sha ||
		pr.headRefName !== checkout.branch
	)
		throw new ExpectedCliError('PR head must match the checked-out feature branch');
}

export async function reconcileLanding(
	target: { id: string; pr: number },
	queue: LandingPort,
	git: ReturnType<typeof trackerLandingGit>
) {
	const { repo } = await git.checkout();
	const common = { ...target, repo, ticket: randomUUID() };
	const { pinned, reason } = await queue({ ...common, action: 'inspect' });
	if (!pinned) throw new ExpectedCliError(reason);
	const result = await git.pull(repo, target.pr);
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
	return 'Reconciled ' + repo + '#' + target.pr + ' and released the landing slot';
}
