// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import type { CalloutBox, ViewViewport } from './uiWiringViews.types';

const label = z.string().trim().min(1).max(240);

export const viewViewportSchema = z.enum(['desktop', 'tablet', 'phone']);

export const VIEWPORT_SIZES: Record<ViewViewport, { width: number; height: number }> = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 768, height: 1024 },
	phone: { width: 390, height: 844 }
};

export const VIEWPORT_ORDER: ViewViewport[] = ['desktop', 'tablet', 'phone'];

export const calloutBoxSchema = z.strictObject({
	x: z.number().finite().min(0),
	y: z.number().finite().min(0),
	width: z.number().finite().positive(),
	height: z.number().finite().positive()
});

export const annotatedCalloutSchema = z.strictObject({
	index: z.number().int().positive(),
	kind: z.enum(['action', 'field', 'route']),
	label,
	selector: label,
	component: z.string().min(1).max(240),
	prop: z.string().min(1).max(80),
	factory: label,
	step: label,
	port: label,
	route: label.optional(),
	apiRequest: label.optional(),
	missing: z.boolean(),
	box: calloutBoxSchema
});

export const unmatchedCalloutSchema = z.strictObject({
	kind: z.enum(['action', 'field', 'route']),
	label,
	selector: label,
	component: z.string().min(1).max(240),
	prop: z.string().min(1).max(80),
	factory: label,
	step: label,
	route: label.optional(),
	apiRequest: label.optional(),
	missing: z.boolean()
});

export const annotatedViewSchema = z.strictObject({
	id: label,
	scope: z.enum(['page', 'component']),
	title: label,
	component: z.string().min(1).max(240).optional(),
	viewport: viewViewportSchema,
	width: z.number().int().positive(),
	height: z.number().int().positive(),
	imageDataUri: z.string().startsWith('data:image/png;base64,'),
	callouts: z.array(annotatedCalloutSchema).max(500),
	unmatched: z.array(unmatchedCalloutSchema).max(500).optional(),
	obstacles: z.array(calloutBoxSchema).max(4000).optional()
});

export const stateThumbnailSchema = z.strictObject({
	name: label,
	imageDataUri: z.string().startsWith('data:image/png;base64,'),
	width: z.number().int().positive(),
	height: z.number().int().positive(),
	viewport: viewViewportSchema.optional()
});

export function resolvePlanModel(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	input: Record<string, unknown>,
	explicitModel?: string
): string {
	for (const raw of [input.planModel, input.model, explicitModel]) {
		if (typeof raw === 'string' && raw.trim()) return raw.trim();
	}
	const models = [...new Set((ctx.tally.tokenCalls ?? []).map((c) => c.model).filter(Boolean))];
	if (models.length) return models.join(', ');
	const rungs = [
		...new Set(
			ctx.receipts
				.map((r) => (r.passedRung ? `${r.passedRung.model}:${r.passedRung.effort}` : ''))
				.filter(Boolean)
		)
	];
	if (rungs.length) return rungs.join(', ');
	const first = cfg.modelLadder?.[0];
	if (first) return `${first.model}:${first.effort}`;
	return cfg.mock ? 'mock' : 'unknown';
}

export function pngDimensions(buf: Buffer): { width: number; height: number } {
	return buf.length >= 24
		? { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
		: { width: 1, height: 1 };
}

export function toDataUri(buf: Buffer): string {
	return `data:image/png;base64,${buf.toString('base64')}`;
}

export function unionClip(
	boxes: CalloutBox[],
	bounds: { width: number; height: number }
): CalloutBox | null {
	const pad = 24;
	const visible = boxes.filter(
		(b) => b.x < bounds.width && b.y < bounds.height && b.x + b.width > 0 && b.y + b.height > 0
	);
	if (!visible.length) return null;
	const minX = Math.max(0, Math.min(...visible.map((b) => b.x)) - pad);
	const minY = Math.max(0, Math.min(...visible.map((b) => b.y)) - pad);
	const maxX = Math.min(bounds.width, Math.max(...visible.map((b) => b.x + b.width)) + pad);
	const maxY = Math.min(bounds.height, Math.max(...visible.map((b) => b.y + b.height)) + pad);
	const width = Math.floor(maxX - minX);
	const height = Math.floor(maxY - minY);
	return width >= 1 && height >= 1
		? { x: Math.floor(minX), y: Math.floor(minY), width, height }
		: null;
}

import { parse, type AST } from 'svelte/compiler';

export function boardControls(html: string, stripTags: (value: string) => string) {
	const rows = new Map<string, { label: string; href: string; selector: string }[]>();
	function visit(nodes: AST.Fragment['nodes'], prefix: string) {
		const counts = new Map<string, number>();
		for (const node of nodes) {
			if (node.type !== 'RegularElement') continue;
			const tag = node.name;
			const count = (counts.get(tag) ?? 0) + 1;
			counts.set(tag, count);
			const { key, attrs } = elementKey(node);
			const selector = prefix + tag + ':nth-of-type(' + count + ')';
			if (['a', 'button', 'summary'].includes(tag)) {
				const label =
					attrs.get('aria-label') ?? stripTags(html.slice(node.start, node.end)).slice(0, 100);
				rows.set(key, [
					...(rows.get(key) ?? []),
					{ selector, label, href: attrs.get('href') ?? '' }
				]);
			}
			visit(node.fragment.nodes, selector + ' > ');
		}
	}
	visit(parse(html, { modern: true }).fragment.nodes, '');
	return rows;
}

function elementKey(node: AST.RegularElement) {
	const tag = node.name;
	const attrs = new Map<string, string>();
	for (const a of node.attributes) {
		if (a.type === 'Attribute' && Array.isArray(a.value) && a.value[0]?.type === 'Text')
			attrs.set(a.name, a.value[0].data);
	}
	const id = attrs.get('id');
	const key =
		tag +
		(id ? '#' + id : '') +
		(attrs.get('class') ?? '')
			.split(/\s+/)
			.filter(Boolean)
			.map((c) => '.' + c)
			.join('');
	return { key, attrs };
}
export function stateKey(name: string): string {
	return name.toLowerCase().replace(/[^a-z0-9]+/g, '');
}
