import { mkdir, writeFile } from 'node:fs/promises';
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

function dialogArtboard(size: string, bg: string, cardBg: string) {
	return (
		`<!doctype html><meta name="artboard-size" content="${size}"><style>` +
		`:root{color-scheme:light;--hx-color-background:${bg};--hx-color-surface:${cardBg};--hx-color-text:#0d1a26;--hx-color-border:#d4dae3}` +
		`:root[data-theme="dark"]{color-scheme:dark;--hx-color-background:#0d1a26;--hx-color-surface:#14273a;--hx-color-text:#f2f5fa;--hx-color-border:#1f3144}` +
		`body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:var(--hx-color-background);color:var(--hx-color-text);font-family:sans-serif}` +
		`[role="dialog"]{width:min(420px,90%);padding:24px;border-radius:12px;border:1px solid var(--hx-color-border);background:var(--hx-color-surface)}` +
		`</style><div role="dialog" aria-modal="true"><h1>Work in progress</h1>` +
		`<p>Active sessions running across your linked computers are shown here with their status.</p>` +
		`<button type="button">Close</button></div>`
	);
}

function preShellRemindersBoard(size: string) {
	return (
		`<!doctype html><meta name="artboard-size" content="${size}"><style>` +
		`:root{color-scheme:light;--bg:#dce8f7;--card:#ffffff;--ink:#0d1a26}` +
		`:root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--card:#14273a;--ink:#f2f5fa}` +
		`body{margin:0;background:var(--bg);color:var(--ink);font-family:sans-serif}` +
		`header{padding:20px 24px;background:#c5dbf5}main{padding:24px}` +
		`</style><header><h1>Reminders</h1></header><main><p>Your scheduled reminders for Atlas and Birch appear in this list.</p></main>`
	);
}

async function saveApprovedBoards(
	{ root, git }: TemporaryRepo,
	page: string,
	dir: string,
	boards: { name: string; html: string }[]
) {
	await mkdir(join(root, dir), { recursive: true });
	for (const board of boards) await writeFile(join(root, dir, `${board.name}.html`), board.html);
	git('add', 'designs');
	git('commit', '-qm', `approved ${page} boards`);
	const revision = git('rev-parse', 'HEAD');
	const artboards = boards.map(({ name }) => {
		const path = `${dir}/${name}.html`;
		return { name, path, blob: git('rev-parse', 'HEAD:' + path) };
	});
	await mkdir(join(root, 'designs/pages'), { recursive: true });
	await writeFile(
		join(root, `designs/pages/${page}.json`),
		JSON.stringify({ version: 1, page, decision: 'approved', approvalItem: 'old', revision, artboards, library: [] })
	);
	git('add', 'designs');
	git('commit', '-qm', `approved ${page} manifest`);
}

function dialogModel(prompts: { stage: string; prompt: string }[]) {
	return async (_cwd: string, { prompt }: { prompt: string }) => {
		if (prompt.startsWith('Check the rendered artboards')) {
			prompts.push({ stage: 'review', prompt });
			return { costUsd: 0, data: { findings: [] } };
		}
		const layout = /Draw the (\w+) layout/.exec(prompt)![1];
		prompts.push({ stage: layout, prompt });
		return {
			costUsd: 0,
			data: {
				title: 'Work in progress: ' + layout,
				html: dialogArtboard(layoutSizes[layout] ?? '390x844', '#f2efe3', '#f2f5fa')
			}
		};
	};
}

test(
	'redraw from approved dialog artboards with scrim avoids fill comparison while explicit --reference still compares',
	() =>
		withTempRepo(async (repo) => {
			await saveApprovedBoards(repo, 'HubWorkDialog', 'designs/hub-work-dialog', [
				{ name: 'Desktop', html: dialogArtboard('1440x900', 'rgb(133,131,125)', '#fafcfe') },
				{ name: 'Phone', html: dialogArtboard('390x844', '#f2efe3', '#fafcfe') }
			]);
			const prompts: { stage: string; prompt: string }[] = [];
			const receipt = await drawPageDesign(
				repo.root,
				'HubWorkDialog',
				{ redraw: true },
				{
					call: mockDesignTracker().call,
					publisher: mockDesignPublisher,
					compareReferences: true,
					model: dialogModel(prompts)
				}
			);
			expect(receipt.status).toBe('review');
			expect(receipt.references).toHaveLength(2);
			expect(receipt.artboards.map((a) => a.name)).toEqual(['Desktop', 'Tablet', 'Phone']);
			expect(receipt.attempts.filter((a) => a.stage === 'desktop')).toHaveLength(1);
			const desktopPrompt = prompts.find((p) => p.stage === 'desktop')!.prompt;
			expect(desktopPrompt).toContain('The attached pictures are reference designs a person approved');
			expect(desktopPrompt).not.toContain('where a project token has another value, the picture wins');

			const refReceipt = await drawPageDesign(
				repo.root,
				'HubWorkDialog',
				{ redraw: true, reference: [receipt.references[0].path] },
				{
					call: mockDesignTracker().call,
					publisher: mockDesignPublisher,
					compareReferences: true,
					model: dialogModel([])
				}
			);
			expect(refReceipt.status).toBe('blocked');
			expect(refReceipt.reason).toMatch(/likeness|lacks the reference's fill/);
		}),
	120_000
);

test(
	'redraw of a pre-shared-shell Hub page does not hit desktop fill-comparison retries against old shell colours',
	() =>
		withTempRepo(async (repo) => {
			await saveApprovedBoards(repo, 'HubRemindersPage', 'designs/hub-drawn-pages', [
				{ name: 'RemindersDesktop', html: preShellRemindersBoard('1440x900') },
				{ name: 'RemindersPhone', html: preShellRemindersBoard('390x844') }
			]);
			const receipt = await drawPageDesign(
				repo.root,
				'HubRemindersPage',
				{ redraw: true },
				{
					call: mockDesignTracker().call,
					publisher: mockDesignPublisher,
					compareReferences: true,
					model: async (_cwd, { prompt }) => {
						if (prompt.startsWith('Check the rendered artboards'))
							return { costUsd: 0, data: { findings: [] } };
						const layout = /Draw the (\w+) layout/.exec(prompt)![1];
						const html =
							`<style>.page{padding:24px;background:var(--hx-color-background);color:var(--hx-color-text)}</style>` +
							`<div class="page"><header><h1>Reminders</h1></header>` +
							`<p>Your scheduled reminders for Atlas and Birch appear in this list.</p></div>`;
						return { costUsd: 0, data: { title: 'Reminders: ' + layout, html } };
					}
				}
			);
			expect(receipt.status).toBe('review');
			expect(receipt.attempts.filter((a) => a.stage === 'desktop')).toHaveLength(1);
			expect(receipt.artboards.map((a) => a.name)).toEqual(['Desktop', 'Tablet', 'Phone']);
		}),
	120_000
);
