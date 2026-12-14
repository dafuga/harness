// @harness-uid u_kw7hf3onif
import { lstatSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import { DESIGN_ACTIONS } from './factoryRunAdapterRegistry';
import { shootSheetPng } from './factoryPlanTable';

const DESIGN_FILE = /^designs\/[\w-]+\/[\w.-]+\.(?:html|png|json|md)$/;
const SHARED_INPUT =
	/^packages\/reports\/src\/(?:configs\/shared-primitives\/appStyleTokensConfig\.ts|components\/(?:explorer-ui\/explorer-kit\/)?(?:Card|Pill|Notice|EmptyState|Modal|Select)\.svelte)$/;

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function boardViewport(request: Record<string, unknown>) {
	if (request.artboard !== true) return undefined;
	const { width, height } = request;
	const size =
		typeof width === 'number' &&
		typeof height === 'number' &&
		parseArtboardSize(width + 'x' + height);
	if (!size) throw coded('E_BAD_ACTION_REQUEST', 'Expected a supported artboard width and height');
	return size;
}

export async function renderAction(root: string, request: Record<string, unknown>) {
	const board = boardViewport(request);
	const dir = mkdtempSync(join(tmpdir(), 'factory-run-render-'));
	try {
		const file = join(dir, 'render.png');
		const size = board ?? Number(request.width ?? 390);
		await shootSheetPng(root, String(request.html ?? ''), size, file);
		const png = readFileSync(file);
		if (
			board &&
			(png.length < 24 ||
				png.readUInt32BE(16) !== board.width ||
				png.readUInt32BE(20) !== board.height)
		)
			throw coded('E_BAD_ACTION_RESULT', 'Captured PNG differs from the declared artboard size');
		return { png: png.toString('base64'), format: 'png' };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function allowedDesignFile(action: string, path: string) {
	const read = action === 'repo:read-design-inputs';
	const approval = action === 'repo:write-approved-json' || action === 'git:commit-approved';
	if (read) return SHARED_INPUT.test(path) || DESIGN_FILE.test(path);
	return DESIGN_FILE.test(path) && approval === path.toLowerCase().endsWith('/approved.json');
}

function checkDesignPath(base: string, action: string, path: unknown) {
	if (typeof path !== 'string' || !allowedDesignFile(action, path))
		throw coded('E_PATH_OUTSIDE', 'Expected a scoped design file');
	if (lstatSync(base, { throwIfNoEntry: false })?.isSymbolicLink())
		throw coded('E_PATH_OUTSIDE', 'Design paths cannot use symbolic links');
	let current = base;
	for (const segment of path.split('/')) {
		current = join(current, segment);
		if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink())
			throw coded('E_PATH_OUTSIDE', 'Design paths cannot use symbolic links');
	}
}

export function checkDesignRequest(
	root: string,
	filesDir: string,
	action: string,
	request: Record<string, unknown>
) {
	if (!Object.hasOwn(DESIGN_ACTIONS, action)) return;
	const base = action === 'repo:read-design-inputs' ? root : filesDir;
	if (action.startsWith('tracker:')) return;
	const paths = action.startsWith('git:') ? request.paths : [request.path];
	if (!Array.isArray(paths) || !paths.length)
		throw coded('E_BAD_ACTION_REQUEST', 'Missing design paths');
	for (const path of paths) checkDesignPath(base, action, path);
	if (new Set(paths.map((path) => path.split('/')[1])).size !== 1)
		throw coded('E_PATH_OUTSIDE', 'Commit files for one design at a time');
}
