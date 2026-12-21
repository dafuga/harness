import { PNG } from 'pngjs';
import { designTarget } from '../../src/commands/planning-collaboration/design-command/prototypeDesignTarget';
import { perception } from './checkUnitPerception';
import contracts from '../../packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json' with { type: 'json' };
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { comparePixels } from './checkUnitPixels';
import { digest, readReference } from './checkUnitReferences';
import { partKey, reviewBody, submitReview } from './checkUnitReview';
import type { Shot } from './checkUnitProtocol.types';

const directory = join(homedir(), '.local/state/harness/test-units/reviews');

export function approvedBuild(id: string, dir = directory) {
	const pointer = join(dir, digest(id) + '.build');
	if (!existsSync(pointer)) return;
	const key = readFileSync(pointer, 'utf8');
	if (!/^[a-f0-9]{64}$/.test(key)) throw Error('Invalid build reference key');
	const body = readFileSync(join(dir, key + '.pending'), 'utf8');
	const decision = JSON.parse(readFileSync(join(dir, key + '.receipt'), 'utf8'));
	const request = JSON.parse(body);
	if (
		digest(body) !== key ||
		request.id !== id ||
		!request.build ||
		decision.id !== id ||
		decision.key !== key ||
		decision.action !== 'approve' ||
		decision.scope !== 'build-reference' ||
		!decision.actor ||
		!Number.isFinite(Date.parse(decision.at))
	)
		throw Error('Invalid build approval');
	return {
		key,
		image: Buffer.from(request.actual, 'base64'),
		design: request.build.design as string
	};
}

export function comparePair(
	design: Buffer,
	actual: Buffer,
	build: Buffer | undefined,
	accepted: boolean,
	minimum = 90,
	layout = false
) {
	const target = comparePixels(design, actual);
	const metrics = perception(PNG.sync.read(design), PNG.sync.read(actual), layout);
	const match = accepted ? 100 : metrics.perceptualMatch;
	const regression = build && comparePixels(build, actual, 0);
	return {
		...metrics,
		match,
		designPassed: match >= minimum,
		buildMatch: regression?.match,
		buildPassed: regression?.different === 0,
		designDiff: target.diff,
		buildDiff: regression?.diff
	};
}

function designIdentity(root: string, shot: Shot, reference: ReturnType<typeof readReference>) {
	const paths = [shot.part, 'Hub' + shot.part].flatMap((name) =>
		['pages', 'components'].map((group) => join(root, 'designs', group, name + '.json'))
	);
	const designs = paths.map((path) => (existsSync(path) ? digest(readFileSync(path)) : null));
	const contract = Object.values(contracts.contracts).find((c) => c.id === shot.part);
	const art = join(
		root,
		'designs',
		'harness-hub',
		shot.part.replace(/^Hub/, '').replace(/Page$/, '') +
			(shot.viewport === 'phone' ? 'Phone' : 'Desktop') +
			'.html'
	);
	if (existsSync(art)) designs.push(digest(readFileSync(art)));
	return digest(
		JSON.stringify([
			reference.prototype,
			reference.sha256,
			designs,
			contract,
			designTarget(shot.part)
		])
	);
}

function captureError(
	designRequired: boolean,
	designPassed: boolean,
	needsBuild: boolean,
	hasPrior: boolean
) {
	// No approved build reference: the prototype is the target; a pass proposes one for review.
	if (!hasPrior) return designPassed ? undefined : 'Prototype target not reached';
	if (designRequired && !designPassed) return 'Prototype target not reached';
	if (!needsBuild) return undefined;
	return hasPrior ? 'Build reference requires approval' : 'Missing approved build reference';
}

function submitCaptureReviews(ctx: {
	reference: ReturnType<typeof readReference>;
	image: Buffer;
	path: string;
	dir: string;
	prior: ReturnType<typeof approvedBuild>;
	design: string;
	minimum: number;
	result: ReturnType<typeof comparePair>;
	body: (images: Buffer[]) => string;
}) {
	const { reference, image, path, dir, prior, design, minimum, result, body } = ctx;
	const toleranceApplied =
		!!result.designDiff && submitReview(body([reference.image, image, result.designDiff]), dir);
	const match = toleranceApplied ? 100 : result.perceptualMatch;
	const designPassed = match >= minimum;
	if (result.designDiff) writeFileSync(path + '.diff.png', result.designDiff);
	if (result.buildDiff) writeFileSync(path + '.build-diff.png', result.buildDiff);
	const designRequired = !!prior && prior.design !== design;
	const needsBuild = !result.buildPassed || designRequired;
	const buildProposed = needsBuild && (prior ? !designRequired || designPassed : designPassed);
	if (buildProposed) {
		const baseline = prior?.image ?? reference.image;
		const diff = result.buildDiff ?? (prior ? image : (result.designDiff ?? image));
		const request = JSON.parse(body([baseline, image, diff]));
		request.build = { previous: prior?.key ?? null, design, match };
		submitReview(JSON.stringify(request), dir);
	}
	return { toleranceApplied, match, designPassed, designRequired, needsBuild, buildProposed };
}

function buildCaptureEvidence(
	result: ReturnType<typeof comparePair>,
	review: ReturnType<typeof submitCaptureReviews>,
	minimum: number,
	hasPrior: boolean
) {
	return {
		exactMatch: result.exactMatch,
		perceptualMatch: result.perceptualMatch,
		offsetX: result.offsetX,
		offsetY: result.offsetY,
		backgroundShift: result.backgroundShift,
		toleranceApplied: review.toleranceApplied,
		designTarget: minimum,
		match: review.match,
		buildMatch: result.buildMatch,
		designRequired: review.designRequired,
		designPassed: review.designPassed,
		buildPassed: result.buildPassed,
		buildProposed: review.buildProposed,
		error: captureError(review.designRequired, review.designPassed, review.needsBuild, hasPrior)
	};
}

export function compareCapture(
	root: string,
	shot: Shot,
	image: Buffer,
	path: string,
	dir = directory
) {
	const prior = approvedBuild(shot.id, dir);
	let reference;
	try {
		reference = readReference(root, shot);
	} catch (error) {
		const regression = prior && comparePixels(prior.image, image, 0);
		return {
			buildMatch: regression?.match,
			buildPassed: regression?.different === 0,
			designPassed: false,
			designError: String(error),
			error: String(error)
		};
	}
	const design = designIdentity(root, shot, reference);
	const minimum = designTarget(shot.part);
	const result = comparePair(
		reference.image,
		image,
		prior?.image,
		false,
		minimum,
		shot.part === 'AppShell'
	);
	const body = (images: Buffer[]) =>
		reviewBody(
			shot.id,
			reference.prototype.version,
			digest(partKey(root, shot.id) + design),
			reference.prototype.sha256,
			images
		);
	const review = submitCaptureReviews({
		reference,
		image,
		path,
		dir,
		prior,
		design,
		minimum,
		result,
		body
	});
	const evidence = buildCaptureEvidence(result, review, minimum, !!prior);
	const payload = {
		shot,
		prototype: reference.prototype,
		reference: reference.sha256,
		actual: digest(image),
		build: prior?.key,
		...evidence
	};
	writeFileSync(path + '.json', JSON.stringify(payload));
	return evidence;
}
