// @harness-uid u_mivrfzcqpq
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	formatAiModelLadder,
	type FactorySpec,
	type FactoryStep
} from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import type { FactoryDesignDiagrams } from './factoryDesign.types';

const SHEET_CSS = `:root{--bg:#f8fafc;--ink:#0f172a}
*{box-sizing:border-box}
body{margin:0;padding:24px 12px;background:var(--bg);color:var(--ink);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{max-width:360px;margin:0 auto}
h1{margin:0 0 12px;font-size:18px;overflow-wrap:anywhere}
svg{display:block;max-width:100%;height:auto}`;

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

const BOX_W = 320;
const BOX_LINE_H = 18;
const BOX_BASE_H = 46;
const BADGE_MAX_CHARS = 42;
const GAP = 32;

/** Wrap a badge at ` → ` or ` · ` boundaries so every line fits inside the 320px phone box. */
function wrapBadgeLines(badge: string): string[] {
	if (badge.length <= BADGE_MAX_CHARS) return [badge];
	const sep = badge.includes(' → ') ? ' → ' : ' · ';
	const parts = badge.split(sep);
	const lines: string[] = [];
	let current = '';
	for (const part of parts) {
		const next = current ? `${current}${sep}${part}` : part;
		if (current && next.length > BADGE_MAX_CHARS) {
			lines.push(current);
			current = `${sep.trim()} ${part}`;
		} else {
			current = next;
		}
	}
	if (current) lines.push(current);
	return lines;
}

function stepStyle(step: FactoryStep) {
	if (step.kind === 'ai') {
		return {
			badge: `AI · ${formatAiModelLadder(step.ai)}`,
			fill: '#eef2ff',
			stroke: '#4f46e5',
			badgeColor: '#4338ca'
		};
	}
	const rework = step.fixLoop ? ` · rework ≤${step.fixLoop.maxRounds}` : '';
	if (step.kind === 'call-factory') {
		const modes = step.callFactory.modes?.join('+') ?? '';
		const cap = step.callFactory.budgetUsd ? `$${step.callFactory.budgetUsd}` : '';
		const meta = [modes, cap].filter(Boolean).join(', ');
		return {
			badge: `FACTORY · ${step.callFactory.factory}${meta ? ` (${meta})` : ''}${rework}`,
			fill: '#ecfdf5',
			stroke: '#059669',
			badgeColor: '#047857'
		};
	}
	return { badge: `CODE${rework}`, fill: '#ffffff', stroke: '#475569', badgeColor: '#334155' };
}

function renderStepBox(
	step: FactoryStep,
	y: number,
	last: boolean
): { svg: string; height: number } {
	const style = stepStyle(step);
	const lines = wrapBadgeLines(style.badge);
	const boxH = BOX_BASE_H + lines.length * BOX_LINE_H;
	const arrow = last
		? ''
		: `<line x1="180" y1="${y + boxH}" x2="180" y2="${y + boxH + GAP - 4}" stroke="#64748b" stroke-width="2" marker-end="url(#arr)"/>`;
	const badgeFont = lines.length > 1 ? 12 : 13;
	const badgeLines = lines
		.map(
			(line, idx) =>
				`<text x="34" y="${y + 48 + idx * BOX_LINE_H}" font-size="${badgeFont}" fill="${style.badgeColor}">${escapeHtml(line)}</text>`
		)
		.join('\n');
	const svg = `<rect x="20" y="${y}" width="${BOX_W}" height="${boxH}" rx="10" fill="${style.fill}" stroke="${style.stroke}" stroke-width="1.5"/>
<text x="34" y="${y + 26}" font-size="15" font-weight="600" fill="#0f172a">${escapeHtml(step.id)}</text>
${badgeLines}${arrow}`;
	return { svg, height: boxH };
}

/** The factory line, top to bottom, so every box stays readable at phone width. */
function renderStepSvg(steps: FactoryStep[]): string {
	let y = 4;
	const boxes: string[] = [];
	for (let i = 0; i < steps.length; i += 1) {
		const rendered = renderStepBox(steps[i], y, i === steps.length - 1);
		boxes.push(rendered.svg);
		y += rendered.height + (i === steps.length - 1 ? 4 : GAP);
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 ${y}" width="360" role="img" aria-label="Factory line diagram">
<defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#64748b"/></marker></defs>
${boxes.join('\n')}</svg>`;
}

/** The review sheet is only the factory-line diagram; everything else stays in factory.json. */
export function buildFactoryReviewSheetHtml(spec: FactorySpec): string {
	return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(spec.name)} factory line</title><style>${SHEET_CSS}</style></head>
<body><main>
<h1>${escapeHtml(spec.name)} factory line</h1>
${renderStepSvg(spec.steps)}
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
	const html = buildFactoryReviewSheetHtml(options.spec);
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
