import { ExpectedCliError } from '../../src/core/errors';
import { checkGit, emptyCheckCommit } from './checkGit';
import { pushLease, pushOptions } from './checkLease';
import { expiredNucMessage } from './checkScheduling';

const nucPrefix = 'refs/harness/nuc/v1/';
const offerRef = nucPrefix + 'offer';

function message(value: unknown) {
	return JSON.stringify(value) + '\n';
}

function readNucRefs(repo: string, refs: string[]) {
	const lines = checkGit(repo, ['ls-remote', '--refs', 'origin', ...refs]).split('\n');
	return refs.map((ref) => lines.find((line) => line.endsWith('\t' + ref))?.split('\t')[0]);
}

function fetchRef(repo: string, ref: string) {
	checkGit(repo, ['fetch', '--no-tags', '--no-auto-gc', '--no-write-fetch-head', 'origin', ref]);
}
function validClaim(repo: string, ref: string, offer: string, claim: string) {
	fetchRef(repo, ref);
	const { worker } = JSON.parse(checkGit(repo, ['show', '-s', '--format=%B', claim]));
	return (
		typeof worker === 'string' &&
		/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(worker) &&
		claim === emptyCheckCommit(repo, message({ offer, worker }), false)
	);
}

// Delete only this challenge's observed refs. A concurrent replacement must survive.
function revokeOffer(repo: string, refs: string[], offer: string) {
	const current = readNucRefs(repo, refs);
	const remove = refs.filter((ref, i) => current[i] && (ref !== offerRef || current[i] === offer));
	if (remove.length) {
		const leases = remove.map(
			(ref) => '--force-with-lease=' + ref + ':' + current[refs.indexOf(ref)]
		);
		const deletes = remove.map((ref) => ':' + ref);
		checkGit(repo, [...pushOptions, '--atomic', ...leases, 'origin', ...deletes]);
	}
	return current;
}

function expiredOffer(repo: string) {
	const [prior] = readNucRefs(repo, [offerRef]);
	if (!prior) return undefined;
	fetchRef(repo, offerRef);
	const canonical = expiredNucMessage(checkGit(repo, ['show', '-s', '--format=%B', prior]));
	if (!canonical || emptyCheckCommit(repo, canonical, false) !== prior)
		throw new ExpectedCliError('Another shared check offer is active.');
	return prior;
}

export async function publishNucOffer(
	repo: string,
	job: { nonce: string; expires: number },
	receipt: string,
	enabled: () => boolean
) {
	const refs = [offerRef, nucPrefix + 'claims/' + job.nonce, nucPrefix + 'results/' + job.nonce];
	const offer = emptyCheckCommit(repo, message(job), true);
	const target = { repo, remote: 'origin', ref: offerRef, owner: job.nonce };
	const prior = expiredOffer(repo);
	if (!enabled()) return false;
	pushLease(target, prior, offer);
	let proof, final;
	try {
		proof = await awaitResult(repo, refs, { offer, receipt }, enabled);
	} finally {
		final = revokeOffer(repo, refs, offer);
	}
	return !!proof && enabled() && final.every((oid, i) => oid === proof[i]);
}

async function awaitResult(
	repo: string,
	refs: string[],
	{ offer, receipt }: { offer: string; receipt: string },
	enabled: () => boolean
) {
	let claim: string | undefined;
	const deadline = Date.now() + 45_000;
	while (enabled()) {
		const current = readNucRefs(repo, refs);
		const [active, worker, output] = current;
		if (active !== offer) return undefined;
		if (!claim) {
			if (Date.now() >= deadline) return undefined;
			if (worker && !validClaim(repo, refs[1], offer, worker)) return undefined;
			claim = worker;
		} else if (claim !== worker) return undefined;
		if (output) return verified(current, receipt, repo);
		await Bun.sleep(1000);
	}
	return undefined;
}

function verified(current: (string | undefined)[], receipt: string, repo: string) {
	const [offer, claim, output] = current;
	return claim && output === emptyCheckCommit(repo, message({ offer, claim, receipt }), false)
		? current
		: undefined;
}
