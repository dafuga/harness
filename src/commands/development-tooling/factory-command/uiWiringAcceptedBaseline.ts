import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export interface AcceptedTargetBaseline {
	path: string;
	svelte: string;
	cssFiles: Array<{ path: string; content: string }>;
}

export interface AcceptedReferenceImage {
	viewport: 'desktop' | 'tablet' | 'phone';
	path: string;
}

/**
 * Resolve an accepted existing version of a target (Svelte + sibling CSS files) on disk
 * so rebuilding it is treated as a CHANGE that preserves look, structure, and tokens.
 */
export function resolveAcceptedTargetBaseline(
	root: string,
	targetPath: string
): AcceptedTargetBaseline | undefined {
	if (!targetPath.endsWith('.svelte')) return undefined;
	const full = join(root, targetPath);
	if (!existsSync(full)) return undefined;
	const svelte = readFileSync(full, 'utf8');
	const dir = dirname(full);
	const relDir = dirname(targetPath);
	const stem = basename(targetPath, '.svelte');
	const cssFiles: Array<{ path: string; content: string }> = [];
	try {
		for (const entry of readdirSync(dir).sort()) {
			if (entry === `${stem}.css` || (entry.startsWith(`${stem}.`) && entry.endsWith('.css'))) {
				cssFiles.push({
					path: join(relDir, entry),
					content: readFileSync(join(dir, entry), 'utf8')
				});
			}
		}
	} catch {
		/* ignore unreadable dir */
	}
	return { path: targetPath, svelte, cssFiles };
}

/** Format the code-part CHANGE prompt starting from the accepted version's Svelte and CSS. */
export function formatAcceptedBaselinePrompt(baselines: readonly AcceptedTargetBaseline[]): string {
	if (!baselines.length) return '';
	const blocks: string[] = [];
	for (const b of baselines) {
		const parts = [
			`CHANGE TO ACCEPTED VERSION (starting point for ${b.path}):`,
			'Keep the look, layout structure, landmarks, icons/logos, colours/tokens, and responsive placement of this accepted version intact; change ONLY what the new plan and coordinator findings name.',
			'Only the PROPS follow the new plan (update $props() and bindings to match the new plan; keep every unchanged control visible at the same viewports).',
			`Accepted Svelte (${b.path}, data only):`,
			b.svelte.slice(0, 16000)
		];
		for (const css of b.cssFiles) {
			parts.push(`Accepted CSS (${css.path}, data only):`, css.content.slice(0, 8000));
		}
		blocks.push(parts.join('\n'));
	}
	return blocks.join('\n\n');
}

const VIEWPORTS: ReadonlyArray<'desktop' | 'tablet' | 'phone'> = ['desktop', 'tablet', 'phone'];

/**
 * Find accepted reference screenshots for a part (e.g. output/show/013332/HubPagesShell/{desktop,tablet,phone}.png)
 * so eye review compares new captures against the accepted look at all three sizes.
 */
export function findAcceptedReferenceImages(
	root: string,
	partName: string
): AcceptedReferenceImage[] {
	const showRoot = process.env.HARNESS_SHOW_DIR?.trim() || join(root, 'output/show');
	if (!existsSync(showRoot) || !partName.trim()) return [];
	let candidates: Array<{ partDir: string; mtimeMs: number }>;
	try {
		candidates = readdirSync(showRoot)
			.filter((d) => /^\d{6}$/.test(d))
			.map((stamp) => join(showRoot, stamp, partName))
			.filter((partDir) => {
				if (!existsSync(partDir)) return false;
				const srcTxt = join(partDir, 'source.txt');
				if (!existsSync(srcTxt)) return false;
				return /Status:\s*FULL RECEIPT PASSED/i.test(readFileSync(srcTxt, 'utf8'));
			})
			.map((partDir) => ({ partDir, mtimeMs: statSync(partDir).mtimeMs }))
			.sort((a, b) => b.mtimeMs - a.mtimeMs);
	} catch {
		return [];
	}
	for (const { partDir } of candidates) {
		const found: AcceptedReferenceImage[] = [];
		for (const vp of VIEWPORTS) {
			const imgPath = join(partDir, `${vp}.png`);
			if (existsSync(imgPath)) found.push({ viewport: vp, path: imgPath });
		}
		if (found.length === 3) return found;
	}
	return [];
}
