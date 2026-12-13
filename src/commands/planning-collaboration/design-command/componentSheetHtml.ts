import type { ComponentContract, FactoryOwnership, SheetState } from './componentSheet.types';

/** One rendered preview figure on the sheet. */
export type SheetFigure = {
	label: string;
	width: number;
	height: number;
	body: string | null;
	png: string | null;
	error: string | null;
};

/** Everything the sheet HTML needs; built from actual contract and render facts. */
export type ComponentSheetView = {
	contract: ComponentContract;
	ownership: FactoryOwnership;
	errors: string[];
	unresolvedTokens: string[];
	baseFigures: SheetFigure[];
	stateFigures: { state: SheetState; figure: SheetFigure }[];
};

const SHEET_CSS = `:root{--bg:#f8fafc;--ink:#0f172a;--muted:#64748b;--line:#e2e8f0}
*{box-sizing:border-box}
body{margin:0;padding:32px 16px 64px;background:var(--bg);color:var(--ink);font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{max-width:1060px;margin:0 auto}
h1{margin:0 0 4px;font-size:22px}
h2{margin:36px 0 10px;font-size:16px}
.meta{color:var(--muted);margin:0 0 8px}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px}
table{border-collapse:collapse;width:100%;background:#fff}
th,td{border:1px solid var(--line);padding:6px 10px;text-align:left;vertical-align:top}
th{background:#f1f5f9;font-weight:600}
pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto}
figure{margin:0 0 20px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:16px}
figure img{max-width:100%;height:auto;display:block}
figcaption{color:var(--muted);margin-top:8px}
.rendered{overflow:auto}
.error{background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:10px 14px;color:#991b1b}
.gap{color:var(--muted)}`;

function esc(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function jsonText(value: unknown): string {
	return esc(JSON.stringify(value, null, 2));
}

function exampleCell(contract: ComponentContract, name: string): string {
	if (!contract.example || !(name in contract.example)) return '<span class="gap">—</span>';
	return `<details><summary>value</summary><pre>${jsonText(contract.example[name])}</pre></details>`;
}

function inputsSection(contract: ComponentContract): string {
	const rows = contract.props
		.map(
			(prop) =>
				`<tr><td><code>${esc(prop.name)}</code></td><td><code>${esc(prop.type)}</code></td>` +
				`<td>${prop.optional ? 'optional' : 'required'}</td>` +
				`<td>${prop.defaultText ? `<code>${esc(prop.defaultText)}</code>` : '<span class="gap">—</span>'}</td>` +
				`<td>${exampleCell(contract, prop.name)}</td></tr>`
		)
		.join('\n');
	return `<h2>Inputs</h2>
<table><thead><tr><th>Prop</th><th>Type</th><th></th><th>Default</th><th>Module example</th></tr></thead>
<tbody>
${rows}
</tbody></table>`;
}

function rootElement(body: string | null): string | null {
	if (!body) return null;
	const cleaned = body.replace(/<!--[\s\S]*?-->/g, '');
	const match = /<([a-zA-Z][\w-]*)([^>]*)>/.exec(cleaned);
	if (!match) return null;
	const cls = /class="([^"]*)"/.exec(match[2])?.[1];
	return cls ? `${match[1]}.${cls.split(/\s+/).join('.')}` : match[1];
}

function outputsSection(view: ComponentSheetView): string {
	const { contract } = view;
	const root = rootElement(view.baseFigures[0]?.body ?? null);
	const composed = contract.composed.length
		? contract.composed.map((name) => `<code>${esc(name)}</code>`).join(', ')
		: '<span class="gap">none</span>';
	const tokens = view.unresolvedTokens.length
		? `<tr><th>Unresolved token variables</th><td>${view.unresolvedTokens.map((name) => `<code>${esc(name)}</code>`).join(', ')} — read by the rendered styles but defined in neither app-tokens.css nor app-theme-light.css, so the previews paint without them.</td></tr>`
		: '';
	return `<h2>Outputs</h2>
<table><tbody>
<tr><th>Rendered root</th><td>${root ? `<code>${esc(root)}</code>` : '<span class="gap">not rendered</span>'}</td></tr>
<tr><th>Composed components</th><td>${composed}</td></tr>
${tokens}
</tbody></table>`;
}

function actionsSection(contract: ComponentContract): string {
	const callbacks = contract.props.filter((prop) => prop.kind === 'callback');
	if (!callbacks.length) return `<h2>Actions</h2>\n<p class="gap">No callback props declared.</p>`;
	const rows = callbacks
		.map(
			(prop) =>
				`<tr><td><code>${esc(prop.name)}</code></td><td><code>${esc(prop.type)}</code></td></tr>`
		)
		.join('\n');
	return `<h2>Actions</h2>
<table><thead><tr><th>Callback prop</th><th>Signature</th></tr></thead>
<tbody>
${rows}
</tbody></table>`;
}

function figureHtml(figure: SheetFigure): string {
	let inner = '<p class="gap">No preview rendered.</p>';
	if (figure.error) inner = `<p class="error">${esc(figure.error)}</p>`;
	else if (figure.png)
		inner = `<img src="artboards/${esc(figure.png)}" alt="${esc(figure.label)}" width="${figure.width}" height="${figure.height}">`;
	else if (figure.body) inner = `<div class="rendered">${figure.body}</div>`;
	return `<figure>${inner}<figcaption>${esc(figure.label)} — ${figure.width}×${figure.height}</figcaption></figure>`;
}

function statesSection(view: ComponentSheetView): string {
	const { contract, stateFigures } = view;
	if (!contract.example)
		return `<h2>States</h2>\n<p class="gap">No module example, so no states can be rendered.</p>`;
	const stateRows = stateFigures
		.map(
			({ state }) =>
				`<tr><td>${esc(state.label)}</td><td>${esc(state.basis)}</td><td><pre>${jsonText(state.patch)}</pre></td></tr>`
		)
		.join('\n');
	const table = stateFigures.length
		? `<table><thead><tr><th>State</th><th>Basis</th><th>Prop patch over example</th></tr></thead><tbody>\n${stateRows}\n</tbody></table>`
		: '<p class="gap">No contract states beyond the example.</p>';
	const figures = stateFigures.map(({ figure }) => figureHtml(figure)).join('\n');
	return `<h2>States</h2>
${table}
${figures}`;
}

function ownershipSection(view: ComponentSheetView): string {
	const { ownership } = view;
	const records = ownership.records.length
		? `<table><thead><tr><th>Factory</th><th>Step</th><th>Prop</th><th>Plan / target</th><th>Recorded in</th></tr></thead><tbody>
${ownership.records
	.map(
		(record) =>
			`<tr><td><code>${esc(record.factory)}</code></td><td>${esc(record.step ?? '—')}</td>` +
			`<td>${esc(record.prop ?? '—')}</td><td>${esc([record.plan, record.target].filter(Boolean).join(' / ') || '—')}</td>` +
			`<td><code>${esc(record.source)}</code></td></tr>`
	)
	.join('\n')}
</tbody></table>`
		: '';
	const gap = ownership.records.length
		? ''
		: `<p class="gap">No factory record names this component. Searched: ${ownership.searched.map(esc).join(', ') || 'nothing recorded'}.</p>`;
	const composedBy = ownership.composedBy.length
		? `<p>Composed by: ${ownership.composedBy.map((file) => `<code>${esc(file)}</code>`).join(', ')}</p>`
		: '';
	return `<h2>Factory ownership</h2>
${records}
${gap}
${composedBy}`;
}

/** The per-component review sheet: design previews plus the actual contract. */
export function buildComponentSheetHtml(view: ComponentSheetView): string {
	const { contract, errors } = view;
	const design = contract.example
		? view.baseFigures.map(figureHtml).join('\n')
		: '<p class="gap">No module example declared, so no design preview is rendered. Props are not guessed.</p>';
	const errorBox = errors.length ? `<p class="error">${errors.map(esc).join('<br>')}</p>` : '';
	return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(contract.name)} component sheet</title><style>${SHEET_CSS}</style></head>
<body><main>
<h1>${esc(contract.name)}</h1>
<p class="meta"><code>${esc(contract.path)}</code></p>
<p class="meta">Unit id: ${contract.uid ? `<code>${esc(contract.uid)}</code>` : '<span class="gap">not recorded</span>'} ·
Tier: ${contract.tier ? `<code>${esc(contract.tier)}</code>` : '<span class="gap">not declared</span>'} ·
Module example: ${contract.example ? 'declared' : '<span class="gap">none</span>'}</p>
<p class="meta">Generated by <code>harness design component-sheet ${esc(contract.name)}</code> from the declared contract.</p>
${errorBox}
<h2>Design</h2>
${design}
${inputsSection(contract)}
${outputsSection(view)}
${actionsSection(contract)}
${statesSection(view)}
${ownershipSection(view)}
</main></body></html>`;
}
