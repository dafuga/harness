// @harness-uid u_mivrfzcqpq
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FactorySpec, FactoryStep } from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import type { FactoryDesignDiagrams } from './factoryDesign.types';

const SHEET_CSS = `:root{--bg:#f8fafc;--card:#ffffff;--ink:#0f172a;--muted:#475569;--line:#e2e8f0;--accent:#4f46e5}
*{box-sizing:border-box}
body{margin:0;padding:24px;background:var(--bg);color:var(--ink);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{max-width:1160px;margin:0 auto;display:grid;gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;overflow:hidden}
h1{margin:0 0 6px;font-size:22px}
h2{margin:0 0 10px;font-size:15px;color:var(--accent)}
.meta{color:var(--muted);font-size:13px;display:flex;flex-wrap:wrap;gap:12px}
.table-wrap{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:12px}
th,td{text-align:left;padding:8px;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:break-word}
th{color:var(--muted);font-weight:600;white-space:nowrap}
pre{margin:0;padding:12px;background:#0f172a;color:#e2e8f0;border-radius:8px;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}
@media(max-width:520px){body{padding:12px}h1{font-size:18px}thead{display:none}tr{display:block;padding:8px 0;border-bottom:1px solid var(--line)}td{display:flex;justify-content:space-between;gap:12px;padding:3px 0;border:0;text-align:right}td::before{content:attr(data-label);font-weight:600;color:var(--muted);text-align:left;flex-shrink:0}}`;

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function renderStepSvg(steps: FactoryStep[]): string {
	const boxW = 210;
	const boxH = 68;
	const gap = 28;
	const width = Math.max(320, steps.length * (boxW + gap) + 20);
	const items = steps.map((step, index) => {
		const x = 16 + index * (boxW + gap);
		const fill = step.kind === 'ai' ? '#eef2ff' : '#f8fafc';
		const stroke = step.kind === 'ai' ? '#4f46e5' : '#475569';
		const badge = step.kind === 'ai' ? `AI · ${step.ai.model}` : 'CODE';
		const arrow =
			index < steps.length - 1
				? `<line x1="${x + boxW}" y1="48" x2="${x + boxW + gap - 4}" y2="48" stroke="#64748b" stroke-width="2" marker-end="url(#arr)"/>`
				: '';
		return `<rect x="${x}" y="14" width="${boxW}" height="${boxH}" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>
<text x="${x + 12}" y="36" font-size="13" font-weight="600" fill="#0f172a">${escapeHtml(step.id)}</text>
<text x="${x + 12}" y="54" font-size="11" fill="#334155">${escapeHtml(badge)}</text>
<text x="${x + 12}" y="70" font-size="10" fill="#64748b">${escapeHtml(step.placement)}</text>${arrow}`;
	});
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 96" width="100%" role="img" aria-label="Factory line diagram">
<defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#64748b"/></marker></defs>
${items.join('\n')}</svg>`;
}

function renderTable(headers: string[], rows: string[][]): string {
	const head = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
	const body = rows
		.map(
			(cols) =>
				`<tr>${cols
					.map((c, i) => `<td data-label="${escapeHtml(headers[i] ?? '')}">${escapeHtml(c)}</td>`)
					.join('')}</tr>`
		)
		.join('');
	return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function renderSections(spec: FactorySpec, diagrams: FactoryDesignDiagrams): string {
	const steps = renderTable(
		['Step', 'Kind', 'Placement', 'Failure Policy', 'Mock', 'Outside Actions'],
		spec.steps.map((s) => [
			s.id,
			s.kind === 'ai' ? `ai (${s.ai.model} · ${s.ai.effort})` : 'code',
			s.placement,
			s.failurePolicy ?? 'stop',
			s.mock.mode,
			(s.outsideActions ?? []).join(', ') || '—'
		])
	);
	const iface = renderTable(
		['Direction', 'Name', 'Type', 'Description'],
		[
			...spec.interface.inputs.map((f) => ['input', f.name, f.type, f.description]),
			...spec.interface.outputs.map((f) => ['output', f.name, f.type, f.description]),
			...spec.interface.errors.map((e) => ['error', e.code, 'error', e.when])
		]
	);
	const perms = renderTable(
		['Action', 'Scope', 'Limits'],
		spec.permissions.map((p) => [p.action, p.scope, JSON.stringify(p.limits)])
	);
	const fails = renderTable(
		['Action', 'Failure', 'Handling'],
		spec.failures.map((f) => [f.action, f.failure, f.handling])
	);
	const states = spec.states.transitions.map((t) => `${t.from} --[${t.on}]--> ${t.to}`).join('\n');
	return `<section class="card"><h2>Factory Line</h2>${renderStepSvg(spec.steps)}${steps}</section>
<section class="card"><h2>Interface</h2>${iface}</section>
<div class="grid">
<section class="card"><h2>States (${escapeHtml(spec.states.initial)} → ${escapeHtml(spec.states.terminal.join(', '))})</h2><pre>${escapeHtml(states)}</pre></section>
<section class="card"><h2>Mermaid Line Source</h2><pre>${escapeHtml(diagrams.line)}</pre></section>
</div>
<section class="card"><h2>Permissions</h2>${perms}</section>
<section class="card"><h2>Failures</h2>${fails}</section>`;
}

export function buildFactoryReviewSheetHtml(
	spec: FactorySpec,
	diagrams: FactoryDesignDiagrams
): string {
	return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(spec.name)} — Factory Design Review Sheet</title><style>${SHEET_CSS}</style></head>
<body><main>
<section class="card">
<h1>${escapeHtml(spec.name)} — Factory Design</h1>
<p>${escapeHtml(spec.summary)}</p>
<div class="meta">
<span>App: <strong>${escapeHtml(spec.context.app)}</strong></span>
<span>Env: <strong>${escapeHtml(spec.context.environment)}</strong></span>
<span>Acts for: <strong>${escapeHtml(spec.context.actsFor)}</strong></span>
<span>Budget: <strong>$${spec.budget.maxRunUsd.toFixed(2)}</strong> (reserve $${spec.budget.reserveBeforeCallUsd.toFixed(2)})</span>
</div>
</section>
${renderSections(spec, diagrams)}
</main></body></html>`;
}

const PHONE_WIDTH = 390;

async function screenshotSheet(root: string, html: string, shots: Array<[number, number, string]>) {
	let scrollWidth = 0;
	const browser = await (await loadChromium(root)).launch();
	try {
		for (const [width, height, path] of shots) {
			const context = await browser.newContext({
				viewport: { width, height },
				deviceScaleFactor: 1,
				javaScriptEnabled: false
			});
			try {
				await context.route('**/*', (route) => route.abort());
				const page = await context.newPage();
				await page.setContent(html, { waitUntil: 'load' });
				await page.screenshot({ path, fullPage: true });
				if (width === PHONE_WIDTH) {
					scrollWidth = Number(await page.evaluate('document.documentElement.scrollWidth'));
				}
			} finally {
				await context.close();
			}
		}
	} finally {
		await browser.close();
	}
	return scrollWidth;
}

async function renderSheetPngs(root: string, outDir: string, html: string, sheetPath: string) {
	const desktop = join(outDir, 'review-sheet.desktop.png');
	const phone = join(outDir, 'review-sheet.phone.png');
	let scrollWidth: number;
	try {
		scrollWidth = await screenshotSheet(root, html, [
			[1280, 900, desktop],
			[PHONE_WIDTH, 844, phone]
		]);
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		throw new ExpectedCliError(`render-failed: the review sheet did not render: ${reason}`);
	}
	if (scrollWidth > PHONE_WIDTH) {
		throw new ExpectedCliError(
			`render-failed: the sheet scrolls sideways at ${PHONE_WIDTH}px (${scrollWidth}px wide).`
		);
	}
	copyFileSync(phone, sheetPath);
	return { desktop, phone, sheet: { path: sheetPath, width: PHONE_WIDTH, scrollWidth } };
}

/** Write diagrams and the HTML sheet, then sheet.png (390px wide) beside factory.json. */
export async function renderFactoryReviewSheet(options: {
	root: string;
	outDir: string;
	sheetPath: string;
	spec: FactorySpec;
	diagrams: FactoryDesignDiagrams;
	skipPngRender?: boolean;
}) {
	mkdirSync(options.outDir, { recursive: true });
	const diagramPaths: FactoryDesignDiagrams = {
		line: join(options.outDir, 'line.mmd'),
		states: join(options.outDir, 'states.mmd'),
		flows: join(options.outDir, 'flows.mmd'),
		data: join(options.outDir, 'data.mmd')
	};
	for (const key of ['line', 'states', 'flows', 'data'] as const) {
		writeFileSync(diagramPaths[key], options.diagrams[key]);
	}
	const html = buildFactoryReviewSheetHtml(options.spec, options.diagrams);
	const sheetHtmlPath = join(options.outDir, 'review-sheet.html');
	writeFileSync(sheetHtmlPath, html);
	if (options.skipPngRender) {
		const sheet = { path: null, width: PHONE_WIDTH, scrollWidth: null };
		return { diagramPaths, sheetHtmlPath, sheetPngPaths: { desktop: null, phone: null }, sheet };
	}
	const pngs = await renderSheetPngs(options.root, options.outDir, html, options.sheetPath);
	const sheetPngPaths = { desktop: pngs.desktop, phone: pngs.phone };
	return { diagramPaths, sheetHtmlPath, sheetPngPaths, sheet: pngs.sheet };
}
