import { syncPhase, identifyPage } from '../../../utils/development-tooling/buildTiming';
import { proposalSources, reviewProposal } from './existingUiProposal';
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { z } from 'zod';
import { prepareUiTargets } from '../factory-command/factoryRunUiTargets';
import { liveModelCaller } from '../factory-command/factoryRunModel';
import {
	readAndVerifyReferenceCrops,
	sha256Hex
} from '../../planning-collaboration/design-command/prototypeReferenceCropsSchema';
import { designTarget } from '../../planning-collaboration/design-command/prototypeDesignTarget';
import { applyStyles, editableSelectors, editableStyles, proposeStyles } from './existingUiStyles';
import { boxDeltaSchema, collectRefineDiagnostics } from './existingUiDiagnostics';
import type { BuildOptions } from './buildStages.types';

const input = z.object({
	item: z.string(),
	planCommit: z.string(),
	planSha256: z.string(),
	planPath: z.string(),
	parts: z.array(z.string()).min(1),
	approvedPlan: z.record(z.string(), z.unknown()),
	styles: z.array(z.string()).max(12),
	proposal: z.array(z.string()).min(1).max(8).optional(),
	measurements: z
		.array(
			z.object({
				part: z.string(),
				state: z.string(),
				viewport: z.enum(['phone', 'desktop']),
				match: z.number().min(0).max(100),
				expected: z.array(z.number()),
				actual: z.array(z.number()),
				diffImage: z.string().optional(),
				referenceImage: z.string().optional(),
				actualImage: z.string().optional(),
				boxDeltas: z.array(boxDeltaSchema).optional()
			})
		)
		.min(1)
		.max(500)
});

function pinned(root: string, file: string) {
	const path = resolve(root, file);
	if (!path.startsWith(root + '/') || realpathSync(path) !== path)
		throw Error('Expected a local file');
	const bytes = execFileSync('git', ['show', 'HEAD:' + relative(root, path)], {
		cwd: root,
		maxBuffer: 4 * 1024 * 1024
	});
	if (!bytes.equals(readFileSync(path))) throw Error('Uncommitted input: ' + file);
	return bytes.toString();
}

function imports(root: string, files: string[]) {
	const allowed = new Set<string>(files);
	for (const file of files) {
		const source = pinned(root, file);
		for (const m of source.matchAll(
			/^\s*import\s+(?:[^'"]+\s+from\s+)?['"]([^'"]+\.(?:css|svelte))['"];?/gm
		)) {
			const ref = m[1];
			const path = ref.startsWith('$reports/')
				? resolve(root, 'packages/reports/src', ref.slice(9))
				: resolve(root, dirname(file), ref);
			allowed.add(relative(root, path));
		}
	}
	return allowed;
}

function verifyTargetCrops(
	prepared: ReturnType<typeof prepareUiTargets>['prepared'],
	manifest: ReturnType<typeof readAndVerifyReferenceCrops>,
	measurements: z.infer<typeof input>['measurements']
) {
	for (const row of prepared) {
		if (!row.referenceCrops?.length || !measurements.some((m) => m.part === row.part))
			throw Error('Missing capture: ' + row.part);
		for (const link of row.referenceCrops) {
			const crop = manifest.crops[link.id];
			if (crop?.part !== row.part || crop.sha256 !== link.sha256)
				throw Error('Mismatched target reference');
		}
	}
}

function approvedTargets(root: string, name: string, pin: z.infer<typeof input>) {
	const { item, planCommit: from, parts } = pin;
	if (execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim() !== from)
		throw Error('Build requires HEAD pin');
	const { prepared } = prepareUiTargets(root, {
		...pin,
		buildName: name,
		targets: ['page'],
		plan: { item, name, branch: 'build/' + item, from, target: 'page', parts }
	});
	pinned(root, pin.planPath);
	const manifest = readAndVerifyReferenceCrops(dirname(resolve(root, pin.planPath)), {
		verifyFiles: true
	});
	if (manifest.manifestSha256 !== pin.approvedPlan.referenceCropsSha256)
		throw Error('Prototype plan changed');
	verifyTargetCrops(prepared, manifest, pin.measurements);
	return prepared;
}

function assertRefineOptions(options: BuildOptions) {
	if (
		!options.inputs ||
		options.publish !== false ||
		options.mock ||
		process.env.HARNESS_BUILD_MOCK === '1' ||
		options.flow ||
		options.fixture ||
		options.maxModel
	)
		throw Error('Refine requires --inputs and --no-publish, without factory overrides');
}

function loadPinnedStyles(root: string, targetPaths: string[], styles: string[]) {
	const allowed = imports(root, targetPaths);
	const files = new Map<string, string>();
	for (const file of styles) {
		if (
			!allowed.has(file) ||
			!/^packages\/(?:hub|reports)\/src\/[\w./-]+\.(?:css|svelte)$/.test(file)
		)
			throw Error('Unbound style: ' + file);
		files.set(file, pinned(root, file));
	}
	return files;
}

async function applyStyleRefinement(
	root: string,
	name: string,
	options: BuildOptions,
	ctx: {
		pin: z.infer<typeof input>;
		files: Map<string, string>;
		facts: string;
		parts: unknown;
		images: readonly string[];
	}
) {
	const { pin, files, facts, parts, images } = ctx;
	const answer = await proposeStyles(liveModelCaller(root), facts, options.model, { images });
	const changes = applyStyles(
		files,
		z.object({ edits: z.array(z.unknown()) }).parse(answer.data).edits
	);
	const edits = [...changes].filter(([f, s]) => files.get(f) !== s);
	approvedTargets(root, name, pin);
	for (const [file] of edits) pinned(root, file);
	syncPhase('edits', () => {
		for (const [file, text] of edits) writeFileSync(resolve(root, file), text);
	});
	return {
		status: edits.length ? 'needs-verification' : 'blocked',
		mode: 'refine',
		name,
		item: pin.item,
		head: pin.planCommit,
		parts,
		model: answer.model,
		costUsd: answer.costUsd,
		changes: edits.map(([file, css]) => ({ file, sha256: sha256Hex(css) }))
	};
}

// Existing pages already own their event handlers and imports. Unlike a new component
// build, this mode can change only CSS values in styles imported by pinned targets.
export async function refineExistingPage(name: string, options: BuildOptions) {
	assertRefineOptions(options);
	const root = realpathSync(process.cwd());
	const pin = input.parse(JSON.parse(readFileSync(options.inputs!, 'utf8')));
	identifyPage(pin.parts);
	const targets = syncPhase('prototype', () => approvedTargets(root, name, pin));
	const targetPaths = targets.map((t) => t.path);
	const files = loadPinnedStyles(root, targetPaths, pin.styles);
	const parts = targets.map((t) => ({ part: t.part, target: designTarget(t.part), path: t.path }));
	const declarations = [...files].flatMap(([file, css]) => editableStyles(file, css));
	const selectors = [...files].flatMap(([file, css]) => editableSelectors(file, css));
	const measurements = pin.measurements.filter((m) => pin.parts.includes(m.part));
	const cropFiles = new Map(
		targets.flatMap((t) => (t.referenceCrops ?? []).map((c) => [c.id, c.file] as const))
	);
	const diagnostics = collectRefineDiagnostics(root, pin.planPath, cropFiles, measurements);
	const facts = JSON.stringify({
		parts,
		measurements,
		worstCrops: diagnostics.worstCrops,
		selectors,
		declarations,
		goal: options.goal
	});
	if (pin.proposal) {
		if (pin.styles.length) throw Error('Review and style changes must run separately');
		const sources = proposalSources(root, targetPaths, pin.proposal, pinned);
		if (options.dryRun) return { status: 'preview', parts, proposal: pin.proposal };
		const result = await reviewProposal(liveModelCaller(root), sources, facts, options.model);
		return { ...result, head: pin.planCommit, parts };
	}
	if (!files.size) throw Error('Missing styles');
	if (options.dryRun)
		return { status: 'preview', parts, styles: pin.styles, measurements: measurements.length };
	return applyStyleRefinement(root, name, options, {
		pin,
		files,
		facts,
		parts,
		images: diagnostics.images
	});
}
