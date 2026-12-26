// @harness-uid u_4zou4j6afp
import { availableParallelism, freemem, totalmem } from 'node:os';
import { unitJobs } from '../../../scripts/shared-checks/checkUnitJobs';
import type { UnitJob } from '../../../scripts/shared-checks/checkUnitProtocol.types';
import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { submitReview } from '../../../scripts/shared-checks/checkUnitReview';
import {
	approvedBuild,
	compareCapture,
	directory
} from '../../../scripts/shared-checks/checkUnitBuildReference';
import { digest, readReference } from '../../../scripts/shared-checks/checkUnitReferences';
import type { Receipt } from '../../../scripts/shared-checks/checkUnitProtocol.types';

// Budget four GiB per page build and leave at least eight GiB and two cores free.
export function appSlots(
	platform = process.platform,
	free = freemem() / 2 ** 30,
	total = totalmem() / 2 ** 30,
	cores = availableParallelism()
) {
	if (![free, total, cores].every((n) => Number.isFinite(n) && n > 0) || free > total) return 0;
	const memory = Math.floor((free - Math.max(8, total * 0.15)) / 4);
	return Math.max(0, Math.min(platform === 'darwin' ? 1 : 12, Math.max(1, cores - 2), memory));
}

export function pageJobs(root: string, pages: string[], catalog: UnitJob[] = unitJobs(root)) {
	const wanted = new Set(pages);
	if (!wanted.size || wanted.size !== pages.length) throw Error('Expected unique page names');
	const routes = new Set<string>();
	for (const job of catalog) {
		if (job.shot?.kind === 'page' && wanted.has(job.shot.part)) routes.add(job.shot.route);
	}
	const jobs = catalog.filter(
		({ shot }) =>
			shot &&
			(shot.kind === 'page'
				? wanted.has(shot.part)
				: shot.part === 'AppShell' && routes.has(shot.route))
	);
	for (const page of wanted)
		if (!jobs.some((j) => j.shot?.kind === 'page' && j.shot.part === page))
			throw Error('Unknown page ' + page);
	return jobs;
}

export function appReview(root: string, pages: string[], out: string, dir = directory) {
	const shots = new Map(pageJobs(root, pages).map((job) => [job.id, job.shot!]));
	return { root, out, dir, shots, keys: new Map<string, string>() };
}
type Review = ReturnType<typeof appReview>;
export const activeAppReview = new AsyncLocalStorage<Review>();

// Export initial proposals only. An existing baseline cannot be replaced in bulk.
export function collectProposal(review: Review, row: Receipt, incoming?: string) {
	if (
		!row.proposalKey ||
		!review.shots.has(row.id) ||
		!row.designPassed ||
		!Number.isFinite(row.match) ||
		(row.match ?? 0) < 90 ||
		row.buildPassed !== false ||
		!row.buildProposed ||
		row.error
	)
		return false;
	const key = row.proposalKey;
	if (!/^[a-f0-9]{64}$/.test(key)) return false;
	const path = join(review.dir, key + '.pending');
	if ((!incoming && !existsSync(path)) || existsSync(join(review.dir, key + '.receipt')))
		return false;
	if (incoming && (incoming.length > 12500000 || approvedBuild(row.id, review.dir))) return false;
	const body = incoming ?? readFileSync(path, 'utf8');
	if (digest(body) !== key) return false;
	const candidate = JSON.parse(body);
	const ref = readReference(review.root, review.shots.get(row.id)!);
	if (
		candidate.id !== row.id ||
		typeof candidate.actual !== 'string' ||
		!candidate.actual.startsWith('iVBORw0KGgo') ||
		candidate.build?.previous !== null ||
		candidate.build.match !== row.match ||
		candidate.version !== ref.prototype.version ||
		candidate.prototypeHash !== ref.prototype.sha256 ||
		digest(Buffer.from(candidate.reference, 'base64')) !== ref.sha256
	)
		return false;
	if (incoming) submitReview(body, review.dir);
	review.keys.set(row.id, key);
	return true;
}

export function exportProposals(review: Review) {
	const packet = Array.from(review.keys.values(), (key) => {
		const body = readFileSync(join(review.dir, key + '.pending'), 'utf8');
		if (digest(body) !== key) throw Error('Changed pending reference');
		return { key, ...JSON.parse(body) };
	});
	if (!packet.length) return { count: 0 };
	mkdirSync(review.out, { recursive: true });
	const file = join(review.out, 'compare-batch.json');
	writeFileSync(file, JSON.stringify(packet), { mode: 0o600 });
	return { file, count: packet.length };
}

export function reviewAppRound(
	crops: { cropId: string; passed: boolean; referenceSha256: string }[],
	shots: Map<string, { bytes: Buffer }>,
	diffDir: string
) {
	const review = activeAppReview.getStore();
	if (!review) return;
	for (const crop of crops) {
		const shot = review.shots.get(crop.cropId);
		if (!shot) continue;
		review.keys.delete(shot.id);
		if (!crop.passed) continue;
		if (readReference(review.root, shot).sha256 !== crop.referenceSha256)
			throw Error('App crop differs from approved prototype: ' + shot.id);
		mkdirSync(diffDir, { recursive: true });
		const result = compareCapture(
			review.root,
			shot,
			shots.get(shot.id)!.bytes,
			join(diffDir, shot.id + '.built'),
			review.dir
		);
		if (result.error) throw Error(shot.id + ': ' + result.error);
		if (
			'proposalKey' in result &&
			result.proposalKey &&
			!collectProposal(review, { ...result, id: shot.id, elapsedMs: 0 })
		)
			throw Error('Unverified initial build proposal: ' + shot.id);
	}
}

export function packAppShot(body: string, dir = directory) {
	const row = JSON.parse(body) as Receipt;
	if (!row.proposalKey) return '[' + body + ']';
	if (!/^[a-f0-9]{64}$/.test(row.proposalKey)) throw Error('Bad proposal key');
	const proposal = readFileSync(join(dir, row.proposalKey + '.pending'), 'utf8');
	if (digest(proposal) !== row.proposalKey) throw Error('Changed pending reference');
	return JSON.stringify([{ ...row, proposal }]);
}

export function receiveAppShot(row: Receipt & { proposal?: string }) {
	const { proposal, ...receipt } = row;
	const review = activeAppReview.getStore();
	if (review && row.proposalKey && (!proposal || !collectProposal(review, receipt, proposal)))
		throw Error('Missing or mismatched worker capture: ' + row.id);
	return receipt;
}

export const appBuildWorker = { appSlots, pageJobs };
