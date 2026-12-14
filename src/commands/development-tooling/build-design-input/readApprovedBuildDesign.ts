// @harness-uid u_uyj3daq7by
import {
	canvasManifest,
	isArtboardFile,
	isCanvasName
} from '../../../../packages/reports/src/utils/planning-collaboration/canvasManifest';
import { validateFactorySpec } from '../../../../packages/factory-runtime/src';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { fail } from '../../../core/errors';
import type { ResolveBuildDesignDecision } from './readApprovedBuildDesign.types';

const FACTORY_CANVAS_PATTERN = /^factories\/[A-Za-z][A-Za-z0-9_-]{0,63}$/;

function isFactoryCanvas(canvas: string): boolean {
	return FACTORY_CANVAS_PATTERN.test(canvas);
}

function field(header: string[], name: string) {
	const rows = header.filter((line) => line.startsWith(name + ':'));
	if (rows.length !== 1) return fail(`Expected one ${name} in the build design input.`);
	return rows[0].slice(name.length + 1).trim();
}

function artboardRow(line: string, factory: boolean) {
	const columns = line
		.slice(1, -1)
		.split('|')
		.map((cell) => cell.trim());
	const [file, , blob] = columns;
	const validFile = factory ? file === 'factory.json' : isArtboardFile(file);
	if (!line.startsWith('|') || !line.endsWith('|') || columns.length !== 3 || !validFile || !blob)
		return fail('Invalid artboard table row.');
	return { file, blob };
}

function artboardPins(lines: string[], canvas: string) {
	const factory = isFactoryCanvas(canvas);
	const headers = lines.filter((line) => /^\|\s*File\s*\|[^|]+\|\s*Git blob\s*\|$/.test(line));
	if (headers.length !== 1)
		return fail('Expected one artboard table with File and Git blob columns.');
	const start = lines.indexOf(headers[0]) + 1;
	if (!/^\|[\s:|-]+\|$/.test(lines[start] ?? '')) return fail('Invalid artboard table header.');
	const files = new Set<string>();
	const pins = [];
	for (const row of lines.slice(start + 1)) {
		if (!row.trim()) break;
		const { file, blob } = artboardRow(row, factory);
		if (files.has(file)) return fail(`Duplicate artboard: ${file}`);
		files.add(file);
		pins.push({ path: `designs/${canvas}/${file}`, blob });
	}
	if (!pins.length) return fail('At least one approved artboard is required.');
	return pins;
}

function parseInput(text: string) {
	const lines = text.replace(/\r\n/g, '\n').split('\n');
	const end = lines.indexOf('---', 1);
	if (lines[0] !== '---' || end < 1) return fail('Missing build design input frontmatter.');
	const header = lines.slice(1, end);
	const item = field(header, 'approvalItem');
	const canvas = field(header, 'designCanvas');
	if (
		!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item) ||
		(!isCanvasName(canvas) && !isFactoryCanvas(canvas))
	)
		return fail('Invalid approval item or design canvas.');
	return {
		item,
		canvas,
		revision: field(header, 'designRevision'),
		artboards: artboardPins(lines.slice(end + 1), canvas)
	};
}

function requireId(value: string, width: number) {
	if (value?.length !== width || !/^[0-9a-f]+$/.test(value))
		fail('Expected a full Git object ID for this repository.');
}

async function checkFactoryTree(
	git: GitAdapter,
	revision: string,
	canvas: string,
	pins: { path: string; blob: string }[]
) {
	const expectedPath = `designs/${canvas}/factory.json`;
	if (pins.length !== 1 || pins[0].path !== expectedPath)
		fail(`Factory design must pin ${expectedPath}.`);
	const tree = await git.run([
		'--literal-pathspecs',
		'ls-tree',
		'-z',
		revision,
		'--',
		expectedPath
	]);
	const entries = new Set(tree.split('\0'));
	const { blob } = pins[0];
	if (!['100644', '100755'].some((mode) => entries.has(`${mode} blob ${blob}\t${expectedPath}`)))
		fail(`Factory design bytes do not match at ${revision}: ${expectedPath}`);
	const raw = await git.run(['cat-file', 'blob', `${revision}:${expectedPath}`]);
	let parsed: Record<string, unknown>;
	try {
		parsed = JSON.parse(raw) as Record<string, unknown>;
	} catch {
		fail(`Factory design is not valid JSON at ${revision}: ${expectedPath}`);
	}
	const result = validateFactorySpec(parsed);
	if (!result.valid)
		fail(`Factory design failed schema validation at ${revision}: ${result.errors.join('; ')}`);
}

async function checkTree(
	git: GitAdapter,
	revision: string,
	canvas: string,
	pins: { path: string; blob: string }[]
) {
	if ((await git.run(['cat-file', '-t', revision])) !== 'commit')
		fail('Design revision must be a commit.');
	if (isFactoryCanvas(canvas)) {
		await checkFactoryTree(git, revision, canvas, pins);
		return;
	}
	const prefix = `designs/${canvas}/`;
	const manifest = canvasManifest(
		await git.run(['cat-file', 'blob', `${revision}:${prefix}canvas.json`])
	);
	const declared = new Set(manifest.artboards.map(({ file }) => prefix + file));
	const paths = pins.map(({ path }) => path);
	const tree = await git.run(['--literal-pathspecs', 'ls-tree', '-z', revision, '--', ...paths]);
	const entries = new Set(tree.split('\0'));
	for (const { path, blob } of pins) {
		if (!declared.has(path)) fail(`Artboard is absent from the canvas at ${revision}: ${path}`);
		if (!['100644', '100755'].some((mode) => entries.has(`${mode} blob ${blob}\t${path}`)))
			fail(`Artboard bytes do not match at ${revision}: ${path}`);
	}
}

/** Resolve the committed request and check every pin against the independently reviewed canvas. */
export async function readApprovedBuildDesign(
	root: string,
	inputPath: string,
	resolveApproval: ResolveBuildDesignDecision,
	buildRevision = 'HEAD'
) {
	if (!/^specification\/features\/(?:planned|implemented)\/[\w-]+\.md$/.test(inputPath))
		return fail('Expected a committed feature specification path.');
	const git = new GitAdapter(root);
	const base = await git.run([
		'rev-parse',
		'--verify',
		'--end-of-options',
		buildRevision + '^{commit}'
	]);
	const input = parseInput(await git.run(['cat-file', 'blob', `${base}:${inputPath}`]));
	requireId(input.revision, base.length);
	for (const pin of input.artboards) requireId(pin.blob, base.length);
	const review = await resolveApproval(input.item);
	if (
		review?.item !== input.item ||
		review.decision !== 'approved' ||
		review.canvas !== input.canvas
	)
		return fail('The tracker decision does not approve this item and canvas.');
	requireId(review.revision, base.length);
	for (const revision of new Set([review.revision, input.revision, base]))
		await checkTree(git, revision, input.canvas, input.artboards);
	return {
		...input,
		decision: review.decision,
		reviewedRevision: review.revision,
		buildRevision: base,
		inputPath
	};
}
