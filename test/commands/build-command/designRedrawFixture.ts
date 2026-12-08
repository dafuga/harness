import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TemporaryRepo } from '../../support/temporary.types';

export const layoutSizes: Record<string, string> = {
	desktop: '1440x900',
	tablet: '834x1194',
	phone: '390x844'
};

export const checkpointNames = [
	'Signal Tower Climb',
	'Lighthouse Steps',
	'Summit Ridge Camp',
	'Quarry Ridge Sprint',
	'Harbor Fog Crossing',
	'Pine Creek Bridge',
	'Old Mill Gate',
	'North Watchtower'
];

export function checkpointsBoard(
	size: string,
	opts: { count?: number; includeRestore?: boolean; fontFamily?: string } = {}
) {
	const count = opts.count ?? 8;
	const includeRestore = opts.includeRestore ?? true;
	const fontRule = opts.fontFamily ? `font-family:${opts.fontFamily};` : '';
	const items = checkpointNames
		.slice(0, count)
		.map(
			(title) =>
				`<li><button type="button" class="tile"><strong>${title}</strong><span>Atlas Run</span></button></li>`
		)
		.join('');
	const restoreBtn = includeRestore ? '<button type="button">Restore latest</button>' : '';
	return (
		`<!doctype html><meta name="artboard-size" content="${size}"><style>` +
		`:root{color-scheme:light;--bg:#f5f2eb;--card:#ffffff;--ink:#0d1a26;--border:#d4dae3;--primary:#1a56db;--on-primary:#ffffff}` +
		`:root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--card:#14273a;--ink:#f2f5fa;--border:#1f3144;--primary:#4d8bff;--on-primary:#0d1a26}` +
		`body{margin:0;background:var(--bg);color:var(--ink);${fontRule}}` +
		`.page{padding:20px;display:flex;flex-direction:column;gap:16px}` +
		`header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px}` +
		`.actions{display:flex;gap:12px}` +
		`ul{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;list-style:none;margin:0;padding:0}` +
		`.tile{width:100%;padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--card);color:var(--ink);display:flex;flex-direction:column;gap:4px;text-align:left;font:inherit}` +
		`</style><div class="page"><header><h1>Game checkpoints</h1><div class="actions">${restoreBtn}` +
		`<button type="button" style="background:var(--primary);color:var(--on-primary)">New checkpoint</button></div></header>` +
		`<ul>${items}</ul></div>`
	);
}

export async function commitPinnedCheckpointsCanvas(repo: TemporaryRepo) {
	const dir = 'designs/game-checkpoints-page-redraw';
	await mkdir(join(repo.root, dir), { recursive: true });
	await writeFile(
		join(repo.root, dir, 'canvas.json'),
		JSON.stringify({
			schemaVersion: 1,
			name: 'game-checkpoints-page-redraw',
			title: 'GameCheckpointsPage',
			description: 'GameCheckpointsPage',
			artboards: [
				{ file: 'Desktop.html', title: 'GameCheckpointsPage: desktop' },
				{ file: 'Tablet.html', title: 'GameCheckpointsPage: tablet' },
				{ file: 'Phone.html', title: 'GameCheckpointsPage: phone' }
			]
		})
	);
	for (const [name, size] of [
		['Desktop', '1440x900'],
		['Tablet', '834x1194'],
		['Phone', '390x844']
	]) {
		await writeFile(
			join(repo.root, dir, `${name}.html`),
			checkpointsBoard(size, { fontFamily: 'system-ui, sans-serif' })
		);
	}
	repo.git('add', 'designs');
	repo.git('commit', '-qm', 'prior GameCheckpointsPage design');
	const priorCommit = repo.git('rev-parse', 'HEAD');
	const reviewItem = {
		id: 'rev1',
		title: 'Review design: GameCheckpointsPage',
		project: 'harness',
		resolved: 0,
		needs_daniel: 1,
		question: 'Review the design (prior)?',
		attachments: [
			{
				kind: 'design',
				url: `https://github.com/dafuga/harness/tree/${priorCommit}/${dir}`
			}
		]
	};
	return async (args: string[]) =>
		args[0] === 'show' && args[1] === 'rev1'
			? JSON.stringify(reviewItem)
			: JSON.stringify({ open: [], ignored: [] });
}

export function markedCheckpointsHtml(gameColor = 'var(--hx-muted)') {
	const items = checkpointNames
		.map(
			(title) =>
				`<li><button type="button"><strong>${title}</strong><span class="cp-game">Atlas Run</span></button></li>`
		)
		.join('');
	return [
		'<!doctype html><meta name="artboard-size" content="1440x900"><style>',
		'/* harness-shared-css:start */',
		':root{color-scheme:light;--hx-bg:#f5f2eb;--hx-text:#0d1a26;--hx-muted:#66655f;--hx-accent:#2d5a4c;--hx-font:system-ui,sans-serif}',
		':root[data-theme="dark"]{color-scheme:dark;--hx-bg:#0d1a26;--hx-text:#f2f5fa;--hx-muted:#a3a29a;--hx-accent:#9fd1bf;--hx-font:system-ui,sans-serif}',
		'.cp-page{background:var(--hx-bg);color:var(--hx-text);font-family:var(--hx-font);max-width:72rem;margin:0 auto;min-height:100%;padding:20px}',
		'/* harness-shared-css:end */',
		'/* harness-section-css:start:header */',
		'.cp-header{display:flex;justify-content:space-between;align-items:center}',
		'/* harness-section-css:end:header */',
		'/* harness-section-css:start:grid */',
		`.cp-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.cp-game{color:${gameColor}}`,
		'/* harness-section-css:end:grid */',
		'</style><div class="cp-page">',
		'<!-- harness-section:start:header -->',
		'<header class="cp-header"><h1>Game checkpoints</h1><div><button type="button">Restore latest</button><button type="button">New checkpoint</button></div></header>',
		'<!-- harness-section:end:header -->',
		'<!-- harness-section:start:grid -->',
		`<ul class="cp-grid">${items}</ul>`,
		'<!-- harness-section:end:grid -->',
		'</div>'
	].join('\n');
}

export function mockCheckpointsSplitReply(model: string, prompt: string) {
	const isHeader = prompt.includes('id: header');
	return {
		model,
		costUsd: 0.01,
		data: isHeader
			? {
					css: '.cp-header{display:flex;justify-content:space-between;align-items:center}',
					html: '<header class="cp-header"><h1>Game checkpoints</h1><div><button type="button">Restore latest</button><button type="button">New checkpoint</button></div></header>'
				}
			: {
					css: '.cp-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}.cp-game{color:var(--hx-muted)}',
					html: '<ul class="cp-grid"><li><button type="button"><strong>Signal Tower Climb</strong><span class="cp-game">Atlas Run</span></button></li></ul>'
				}
	};
}
