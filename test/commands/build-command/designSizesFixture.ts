import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { PublishedPlan } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { generateDesignPlan } from '../../../src/commands/development-tooling/build-command/generateDesignPlan';
import { fixtureTheme } from './partLookFixture';
import { partTesterWorkspace } from './partTesterFixture';

export const sizesPage = 'SizesPage';
export const sizesFolder = `output/build-plans/${sizesPage}/run-fixture`;
export const sizesRows = `${sizesFolder}/part-rows.json`;

const light = {
	'--hx-fixture-ground': '#ffffff',
	'--hx-fixture-ink': '#101418',
	'--hx-fixture-line': '#b2b8bf'
};
const dark: typeof light = {
	'--hx-fixture-ground': '#16202b',
	'--hx-fixture-ink': '#f2f5fa',
	'--hx-fixture-line': '#4a5d72'
};
const declared = (tokens: typeof light) =>
	Object.entries(tokens)
		.map(([name, value]) => `${name}: ${value};`)
		.join(' ');

/** One artboard of the page: a card of two texts, with the card and heading of its own size. */
function artboard(size: string, card: number, heading: number, theme = true) {
	const night = theme ? `:root[data-theme="dark"] { ${declared(dark)} }` : '';
	return `<!doctype html><html><head><meta charset="utf-8" /><meta name="artboard-size" content="${size}" />
<style>
:root { ${declared(light)} }
${night}
html, body { margin: 0; background: var(--hx-fixture-ground); color: var(--hx-fixture-ink); }
section { box-sizing: border-box; width: ${card}px; margin: 16px; padding: 12px; border: 1px solid var(--hx-fixture-line); background: var(--hx-fixture-ground); color: var(--hx-fixture-ink); font: 14px/20px Arial, sans-serif; }
h3 { margin: 0 0 8px; font: 700 ${heading}px/28px Arial, sans-serif; letter-spacing: 0; }
p { margin: 0; }
</style></head><body><main><section><h3>Done today</h3><p>Bread and oat milk</p></section></main></body></html>`;
}

export const sizeArtboards = {
	desktop: { path: 'designs/sizes/SizesDesktop.html', html: artboard('1280x800', 400, 20) },
	tablet: { path: 'designs/sizes/SizesTablet.html', html: artboard('834x1194', 600, 24) },
	phone: { path: 'designs/sizes/SizesPhone.html', html: artboard('390x844', 340, 18) }
};

/** The replies one real plan run of the page would record: no model is called to replay them. */
function recordReplies(folder: string) {
	mkdirSync(folder, { recursive: true });
	const record = (step: string, output: object) =>
		writeFileSync(
			join(folder, `step-${step}-1.json`),
			JSON.stringify({
				inputs: { prompt: 'fixture' },
				measurement: { model: 'claude-haiku-5-5', costUsd: 0.01 },
				output
			})
		);
	const need = { name: 'List store', description: 'Holds the finished items.' };
	record('data', { data: [{ ...need, usedBy: ['Done card'], repoPath: 'NEW', status: 'new' }] });
	record('main', { sections: [{ name: 'Done card', description: 'A card of finished items.' }] });
	record('shared', { components: [] });
	record('elements-0', { items: [{ name: 'Done card', ids: ['e2'] }] });
	const seen = (name: string) => ({ name, problem: 'none', reason: 'The whole part is shown.' });
	record('vision-check-0-0', { items: [seen(sizesPage), seen('Done card')] });
}

/** A workspace whose Hub theme has the design's colours in both themes, with the design approved. */
export async function sizesWorkspace() {
	const workspace = await partTesterWorkspace();
	const { root } = workspace;
	fixtureTheme(root, declared(light));
	const styles = join(root, 'packages/hub/src/lib/styles/hub-list.css');
	writeFileSync(
		styles,
		`${readFileSync(styles, 'utf8')}\n:root[data-theme='dark'] { ${declared(dark)} }\n`
	);
	const git = (...args: string[]) => String(execFileSync('git', args, { cwd: root })).trim();
	const boards = Object.values(sizeArtboards);
	for (const board of boards) {
		mkdirSync(join(root, dirname(board.path)), { recursive: true });
		writeFileSync(join(root, board.path), board.html);
	}
	git('add', '-A');
	git('commit', '-q', '-m', 'feat: the approved design in three sizes');
	const approved = {
		...{ version: 1, page: sizesPage, decision: 'approved', approvalItem: 'sbk6zejn71' },
		revision: git('rev-parse', 'HEAD'),
		artboards: boards.map(({ path }) => ({
			...{ name: path, path },
			blob: git('rev-parse', `HEAD:${path}`)
		})),
		library: []
	};
	mkdirSync(join(root, 'designs/pages'), { recursive: true });
	writeFileSync(join(root, `designs/pages/${sizesPage}.json`), JSON.stringify(approved));
	git('add', '-A');
	git('commit', '-q', '-m', 'feat: record the approval');
	recordReplies(join(root, '.cache/replies'));
	return workspace;
}

/** Plan the page in mock mode, and keep its run where a build reads a published plan. */
export async function mockPlan(root: string) {
	const result = await generateDesignPlan(sizesPage, root, {
		budget: 1,
		replies: join(root, '.cache/replies')
	});
	cpSync(join(root, result.imageFolder), join(root, sizesFolder), { recursive: true });
	const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
	git('add', '-A');
	git('commit', '-q', '-m', 'chore: keep the mock plan');
	const plan: PublishedPlan = {
		...{ name: sizesPage, folder: sizesFolder },
		...{ designRevision: result.designRevision, approvalItem: result.approvalItem },
		artboards: Object.values(sizeArtboards).map(({ path }) => path),
		...{ main: result.main, shared: [], data: result.data }
	};
	return { result, plan };
}

/**
 * The section as a coder writes it. Told to, it paints its ground a literal white, which only the
 * light theme draws, or keeps the phone's heading on the tablet.
 */
export function doneCard({ literal = false, tabletHeading = 24 } = {}) {
	const ground = literal ? '#ffffff' : 'var(--hx-fixture-ground)';
	return `<script module lang="ts">
	export const example = { title: 'Done today', body: 'Bread and oat milk' };
</script>

<script lang="ts">
	let { title, body }: { title: string; body: string } = $props();
</script>

<section><h3>{title}</h3><p>{body}</p></section>

<style>
	section { box-sizing: border-box; width: 400px; margin: 0; padding: 12px; border: 1px solid var(--hx-fixture-line); background: ${ground}; color: var(--hx-fixture-ink); font: 14px/20px Arial, sans-serif; }
	h3 { margin: 0 0 8px; font: 700 20px/28px Arial, sans-serif; letter-spacing: 0; color: var(--hx-fixture-ink); }
	p { margin: 0; }
	@media (max-width: 1100px) { section { width: 600px; } h3 { font-size: ${tabletHeading}px; } }
	@media (max-width: 600px) { section { width: 340px; } h3 { font-size: 18px; } }
</style>
`;
}
