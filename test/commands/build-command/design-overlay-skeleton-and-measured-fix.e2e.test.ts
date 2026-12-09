import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	mockDesignPublisher,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { withTempRepo } from '../../support/temporary';
import type { TemporaryRepo } from '../../support/temporary.types';

const layoutSizes: Record<string, string> = {
	desktop: '1440x900',
	tablet: '834x1194',
	phone: '390x844'
};

function dialogArtboard(size: string) {
	return (
		`<!doctype html><meta name="artboard-size" content="${size}"><style>` +
		`:root{color-scheme:light;--hx-color-background:#f2efe3;--hx-color-surface:#fafcfe;--hx-color-text:#0d1a26;--hx-color-border:#d4dae3}` +
		`:root[data-theme="dark"]{color-scheme:dark;--hx-color-background:#0d1a26;--hx-color-surface:#14273a;--hx-color-text:#f2f5fa;--hx-color-border:#1f3144}` +
		`body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:var(--hx-color-background);color:var(--hx-color-text);font-family:sans-serif}` +
		`[role="dialog"]{width:min(420px,90%);padding:24px;border-radius:12px;border:1px solid var(--hx-color-border);background:var(--hx-color-surface)}` +
		`</style><div role="dialog" aria-modal="true"><h1>Work in progress</h1>` +
		`<p>Active sessions running across your linked computers are shown here with their status.</p>` +
		`<button type="button">Close</button></div>`
	);
}

async function savePrefixedApprovedDialog({ root, git }: TemporaryRepo, page: string) {
	const dir = 'designs/hub-work-dialog';
	await mkdir(join(root, dir), { recursive: true });
	const htmlPath = `${dir}/Desktop.html`;
	await writeFile(join(root, htmlPath), dialogArtboard('1440x900'));
	git('add', 'designs');
	git('commit', '-qm', `approved ${page} board`);
	const revision = git('rev-parse', 'HEAD');
	const blob = git('rev-parse', `HEAD:${htmlPath}`);
	await mkdir(join(root, 'designs/pages'), { recursive: true });
	const manifestPath = join(root, `designs/pages/${page}.json`);
	await writeFile(
		manifestPath,
		JSON.stringify({
			version: 1,
			page,
			decision: 'approved',
			approvalItem: 'old',
			revision,
			artboards: [{ name: `${page}: desktop`, path: htmlPath, blob }],
			library: []
		})
	);
	git('add', 'designs');
	git('commit', '-qm', `approved ${page} manifest`);
	const saved = JSON.parse(await readFile(manifestPath, 'utf8'));
	expect(saved.artboards[0].name).toBe(`${page}: desktop`);
}

function dialogModel(prompts: { stage: string; prompt: string }[], failFirstReview = false) {
	let reviewRound = 0;
	return async (_cwd: string, { prompt }: { prompt: string }) => {
		if (prompt.startsWith('Check the rendered artboards')) {
			prompts.push({ stage: 'review', prompt });
			const findings =
				failFirstReview && ++reviewRound === 1
					? [{ artboard: 'Desktop', theme: 'both', problem: 'Center the dialog.' }]
					: [];
			return { costUsd: 0, data: { findings } };
		}
		const layout = /Draw the (\w+) layout/.exec(prompt)![1];
		prompts.push({ stage: layout, prompt });
		return {
			costUsd: 0,
			data: {
				title: 'Work in progress: ' + layout,
				html: dialogArtboard(layoutSizes[layout] ?? '390x844')
			}
		};
	};
}

test(
	'dialog redraw preserves prefixed rework HTML, desktop parity on tablet, and measured boxes in fix rounds',
	() =>
		withTempRepo(async (repo) => {
			await savePrefixedApprovedDialog(repo, 'HubWorkDialog');
			const prompts: { stage: string; prompt: string }[] = [];
			const receipt = await drawPageDesign(
				repo.root,
				'HubWorkDialog',
				{ redraw: true },
				{
					call: mockDesignTracker().call,
					publisher: mockDesignPublisher,
					compareReferences: false,
					model: dialogModel(prompts, true)
				}
			);
			expect(receipt.status).toBe('review');
			expect(prompts.find((p) => p.stage === 'desktop')!.prompt).toContain(
				'Existing desktop artboard to rework'
			);
			expect(prompts.find((p) => p.stage === 'tablet')!.prompt).toContain('Keep the exact content');
			expect(prompts.filter((p) => p.stage === 'desktop')[1].prompt).toContain(
				'Measured layout boxes'
			);
		}),
	120_000
);

test(
	'fresh standalone dialog draw includes starter overlay skeleton with canonical tokens',
	() =>
		withTempRepo(async (repo) => {
			const prompts: { stage: string; prompt: string }[] = [];
			const receipt = await drawPageDesign(
				repo.root,
				'HubBrowserViewerDialog',
				{ publish: false },
				{
					call: mockDesignTracker().call,
					publisher: mockDesignPublisher,
					compareReferences: false,
					model: dialogModel(prompts)
				}
			);
			expect(receipt.status).toBe('review');
			const desktopPrompt = prompts.find((p) => p.stage === 'desktop')!.prompt;
			expect(desktopPrompt).toContain('.hx-overlay-scrim');
			expect(desktopPrompt).toContain('Starter overlay HTML/CSS skeleton');
		}),
	120_000
);
