// @harness-uid u_iuege4bu7o
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { designsRoot } from '../../../../packages/reports/src/utils/planning-collaboration/canvasManifest';
import { DesignCanvasError } from '../../../../packages/reports/src/models/planning-collaboration/DesignCanvasError';
import type { DesignCanvasData } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { canvasArtifact } from './canvasArtifact';
import { committedCanvas } from './committedCanvas';
import type { Attach } from './attachCanvas.types';

/** Records a committed, pushed canvas as an artifact of one tracker item's planning stage. */
export function attachCanvas(canvas: DesignCanvasData, { root, item, stage, viewer }: Attach) {
	if (!/^[a-z0-9]{4,20}$/.test(item)) throw new DesignCanvasError('--item is a tracker id.');
	const source = committedCanvas(root, `${designsRoot}/${canvas.name}`);
	const shown = JSON.parse(tracker(['show', item, '--json']));
	const artifact = canvasArtifact(
		canvas,
		{ ...source, viewer, ...changePictures(join(root, designsRoot, canvas.name)) },
		shown.planning?.artifacts?.[stage]
	);
	const folder = mkdtempSync(join(tmpdir(), 'harness-design-'));
	try {
		const file = join(folder, 'artifact.json');
		writeFileSync(file, JSON.stringify(artifact));
		tracker(['artifact', item, stage, file]);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
	return artifact;
}

/** Whether every artboard a change run drew is still, byte for byte, the drawing it recorded. */
function stillDrawn(folder: string, drawn: unknown): boolean {
	const files = Object.entries(typeof drawn === 'object' && drawn ? drawn : {});
	return (
		files.length > 0 &&
		files.every(([name, drawing]) => {
			const file = join(folder, name);
			if (!/^[\w-]+\.html$/.test(name) || !existsSync(file)) return false;
			return createHash('sha256').update(readFileSync(file, 'utf8')).digest('hex') === drawing;
		})
	);
}

/**
 * The old | new pictures a change run committed beside the canvas, if it left any. A record whose
 * artboards were drawn again since is of a drawing no longer there and gives none.
 */
function changePictures(folder: string): { diffs?: string[]; mock?: boolean } {
	const file = join(folder, 'change.json');
	if (!existsSync(file)) return {};
	const { diffs, mock, drawn } = JSON.parse(readFileSync(file, 'utf8')) as {
		diffs?: unknown;
		mock?: unknown;
		drawn?: unknown;
	};
	if (!stillDrawn(folder, drawn)) return {};
	const pictures = Array.isArray(diffs) ? diffs.map(String) : [];
	return {
		diffs: pictures.filter(
			(name) => /^diff-[\w-]+\.png$/.test(name) && existsSync(join(folder, name))
		),
		mock: mock === true
	};
}

function tracker(args: string[]): string {
	return execFileSync('tracker', args, { encoding: 'utf8', timeout: 30_000 });
}
