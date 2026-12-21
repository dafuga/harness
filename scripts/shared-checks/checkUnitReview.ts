import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { digest } from './checkUnitReferences';
import { resultKeys } from './checkUnitHistory';
import { unitJobs } from './checkUnitJobs';
let keys: Map<string, string> | undefined;
export function partKey(root: string, id: string) {
	if (!keys) {
		const jobs = unitJobs(root).filter((job) => job.shot);
		const hashes = resultKeys(root, jobs);
		keys = new Map(jobs.map((job, i) => [job.id, hashes[i]!]));
	}
	const hash = keys.get(id);
	if (!hash) throw Error('Unknown part');
	return hash;
}
export function reviewBody(
	id: string,
	version: string,
	partHash: string,
	prototypeHash: string,
	images: Buffer[]
) {
	const [reference, actual, diff] = images.map((image) => image.toString('base64'));
	return JSON.stringify({ id, version, partHash, prototypeHash, reference, actual, diff });
}
export function submitReview(body: string, dir: string) {
	const key = digest(body);
	const receipt = join(dir, key + '.receipt');
	if (existsSync(receipt)) {
		const record = JSON.parse(readFileSync(receipt, 'utf8'));
		return (
			record.key === key &&
			record.scope === 'exact-pixel-difference' &&
			record.action === 'approve' &&
			!!record.actor &&
			Number.isFinite(Date.parse(record.at))
		);
	}
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	const path = join(dir, key + '.pending');
	if (!existsSync(path)) writeFileSync(path, body, { flag: 'wx', mode: 0o600 });
	return false;
}
export function reviewDifference(
	root: string,
	id: string,
	prototype: { version: string; sha256: string },
	images: Buffer[]
) {
	const body = reviewBody(id, prototype.version, partKey(root, id), prototype.sha256, images);
	const dir = join(homedir(), '.local/state/harness/test-units/reviews');
	return submitReview(body, dir);
}

export function initialReference(body: string, dir: string, first: boolean) {
	const key = digest(body);
	submitReview(body, dir);
	if (!first) return;
	if (existsSync(join(dir, key + '.receipt')))
		throw Error('Initial reference already decided. Check Compare before retrying.');
	return key;
}

export function captureError(
	{
		designRequired,
		designPassed,
		needsBuild
	}: { designRequired: boolean; designPassed: boolean; needsBuild: boolean },
	hasPrior: boolean
) {
	if (!hasPrior) return designPassed ? undefined : 'Prototype target not reached';
	if (designRequired && !designPassed) return 'Prototype target not reached';
	if (!needsBuild) return undefined;
	return 'Build reference requires approval';
}
