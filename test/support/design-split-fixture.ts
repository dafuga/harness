import { composeSharedShellArtboard, loadSharedShell } from '../../src/commands/development-tooling/build-command/designSharedShell';
import { DesignCanvasService } from '../../src/services/planning-collaboration/design-canvas-service/DesignCanvasService';

export interface RecordedDesignCall {
	cli: string;
	model: string;
	effort: string;
	limitMs: number;
	prompt: string;
	images: Buffer[];
}

export function largeEntityDesktopHtml(): string {
	const filler = (label: string, n: number) =>
		Array.from(
			{ length: n },
			(_, i) =>
				`<article class="ep-card" data-row="${label}-${i}"><h3>${label} item ${i + 1}</h3><p>Verified detail for ${label} entry ${i + 1} with contract metadata and recent check summary.</p><span class="ep-chip">Passed</span></article>`
		).join('\n');
	return `<style>
.ep-page{box-sizing:border-box;display:flex;flex-direction:column;gap:20px;padding:24px;background:var(--hx-color-background);color:var(--hx-color-text);font-family:system-ui,sans-serif}
.ep-header{display:flex;justify-content:space-between;align-items:center;padding-bottom:12px;border-bottom:1px solid var(--hx-color-border)}
.ep-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.ep-card{padding:14px;border:1px solid var(--hx-color-border);border-radius:10px;background:var(--hx-color-surface-card)}
.ep-chip{display:inline-flex;padding:2px 8px;border-radius:999px;border:1px solid var(--hx-color-border);font-size:12px}
</style>
<div class="ep-page">
<!-- harness-section:start:header -->
<header class="ep-header"><h1>Entity: BuildCommand</h1><span class="ep-chip">Verified</span></header>
<!-- harness-section:end:header -->
<!-- harness-section:start:contract -->
<section class="ep-grid" aria-label="Contract details">${filler('Contract', 12)}</section>
<!-- harness-section:end:contract -->
<!-- harness-section:start:history -->
<section class="ep-grid" aria-label="Revision history">${filler('History', 12)}</section>
<!-- harness-section:end:history -->
<!-- harness-section:start:footer -->
<footer class="ep-footer"><p>All checks verified on main</p></footer>
<!-- harness-section:end:footer -->
</div>`;
}

export function answerDesktopSplitCall(req: RecordedDesignCall) {
	if (req.prompt.includes('Return {"title","html"}')) {
		return {
			title: 'Hub add session: desktop',
			html:
				'<!doctype html><meta name="artboard-size" content="1440x900"><style>' +
				':root{color-scheme:light;--bg:#f2efe3;--ink:#0d1a26}:root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--ink:#f2f5fa}' +
				'body{margin:0;padding:24px;background:var(--bg);color:var(--ink);font:14px system-ui}</style>' +
				'<h1>Add session</h1><p>Choose Studio Mac or Atlas Node to launch a new tracked coding session cleanly.</p><button>Start session</button>'
		};
	}
	if (/outline/i.test(req.prompt) && /sections/i.test(req.prompt)) {
		return {
			title: 'Hub add session: desktop',
			pageClass: 'had-dialog',
			sharedCss:
				':root{color-scheme:light;--bg:#f2efe3;--sf:#ffffff;--ink:#0d1a26;--bd:#d2d6dc;--pri:#755200}' +
				':root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--sf:#101f2d;--ink:#f2f5fa;--bd:#1f3144;--pri:#f3c33b}' +
				'body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.4 system-ui,sans-serif;padding:24px;box-sizing:border-box}' +
				'.had-dialog{max-width:680px;margin:0 auto;background:var(--sf);border:1px solid var(--bd);border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:20px}',
			sections: [
				{ id: 'header', title: 'Dialog header', kind: 'header', spec: 'Title "Add session" and close button.' },
				{ id: 'agent-picker', title: 'Agent & host selection', kind: 'main', spec: 'Choice tiles for selecting target host and agent.' },
				{ id: 'actions', title: 'Dialog actions', kind: 'actions', spec: 'Cancel and Start session buttons.' }
			]
		};
	}
	if (req.prompt.includes('Dialog header'))
		return { css: '.had-hdr{display:flex;justify-content:space-between;align-items:center}.had-hdr h1{margin:0;font-size:20px}', html: '<header class="had-hdr"><h1>Add session</h1><button type="button" aria-label="Close">Close</button></header>' };
	if (req.prompt.includes('Agent & host selection'))
		return { css: '.had-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}.had-tile{padding:12px;border:1px solid var(--bd);border-radius:10px}', html: '<section class="had-grid"><div class="had-tile"><strong>Studio Mac</strong><p>Ready</p></div><div class="had-tile"><strong>Atlas Node</strong><p>Ready</p></div></section>' };
	return { css: '.had-act{display:flex;justify-content:flex-end;gap:12px}.had-act button{min-height:44px;padding:0 16px;border-radius:8px;border:1px solid var(--bd);background:var(--sf);color:var(--ink)}', html: '<footer class="had-act"><button type="button">Cancel</button><button type="button">Start session</button></footer>' };
}

export function answerPhoneSplitCall(req: RecordedDesignCall) {
	if (req.prompt.includes('Return {"title","html"}')) {
		return {
			title: 'EntityPage: phone',
			html: '<style>.ep-ph{padding:16px;color:var(--hx-color-text)}</style><div class="ep-ph"><h1>Entity: BuildCommand</h1><p>Contract 1 History 1 All checks verified on main</p></div>'
		};
	}
	if (req.prompt.includes('Entity: BuildCommand'))
		return { css: '.ep-ph-hdr{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid var(--hx-color-border)}.ep-ph-hdr h1{margin:0;font-size:18px}', html: '<header class="ep-ph-hdr"><h1>Entity: BuildCommand</h1><span>Verified</span></header>' };
	if (req.prompt.includes('Contract details'))
		return { css: '.ep-ph-sec{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;padding:12px 16px}.ep-ph-tile{padding:10px;border:1px solid var(--hx-color-border);border-radius:8px;background:var(--hx-color-surface-card)}', html: '<section class="ep-ph-sec" aria-label="Contract details"><div class="ep-ph-tile"><strong>Contract 1</strong></div><div class="ep-ph-tile"><strong>Contract 2</strong></div></section>' };
	if (req.prompt.includes('Revision history'))
		return { css: '.ep-ph-hist{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;padding:12px 16px}', html: '<section class="ep-ph-hist" aria-label="Revision history"><div class="ep-ph-tile"><strong>History 1</strong></div><div class="ep-ph-tile"><strong>History 2</strong></div></section>' };
	return { css: '.ep-ph-foot{padding:12px 16px;color:var(--hx-color-text-muted);font-size:13px}', html: '<footer class="ep-ph-foot"><p>All checks verified on main</p></footer>' };
}

export async function seedEntitySplitCanvas(root: string, canvas: string) {
	const shell = await loadSharedShell(process.cwd());
	const service = new DesignCanvasService(root);
	service.create(canvas, 'EntityPage');
	const specs = [
		{ name: 'Desktop', layout: 'desktop' as const, width: 1440, height: 900 },
		{ name: 'Tablet', layout: 'tablet' as const, width: 834, height: 1194 },
		{ name: 'Phone', layout: 'phone' as const, width: 390, height: 844 }
	];
	const body =
		'<style>.ep{padding:24px;display:flex;flex-direction:column;gap:16px}.ep-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.ep-card{aspect-ratio:1/1;padding:12px;border:1px solid var(--hx-color-border);border-radius:10px;background:var(--hx-color-surface-card)}</style>' +
		'<div class="ep"><h1>Entity overview</h1><section class="ep-grid"><article class="ep-card"><strong>Atlas</strong></article><article class="ep-card"><strong>Birch</strong></article></section><p>Verified on main</p></div>';
	for (const s of specs) {
		const composed = composeSharedShellArtboard(shell, 'EntityPage', { layout: s.layout, size: s }, body);
		service.add(canvas, s.name, { title: s.name, html: composed.html, size: s });
	}
	return service;
}
