import { resolve } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { hasClass, nodeText, parseHtml, queryAll, queryOne, type HtmlNode } from './htmlQuery';
import { checkComparePanesRow } from './nodeRenderSpecs';
import { checkVideoNavAndEvidenceRow } from './nodeRenderVideoSpecs';
import type { LockedRow, RowShadowResult } from './shadowTypes';

export interface SsrHost {
	renderComponent(
		pkgDir: string,
		relSource: string,
		props: Record<string, unknown>
	): Promise<{ body: string; head: string }>;
	makeSnippet(pkgDir: string, html: string): Promise<unknown>;
	close(): Promise<void>;
}

export function createSsrHost(repoRoot: string): SsrHost {
	const servers = new Map<string, ViteDevServer>();

	async function getServer(pkgDir: string): Promise<ViteDevServer> {
		const existing = servers.get(pkgDir);
		if (existing) return existing;
		const prev = process.cwd();
		process.chdir(resolve(repoRoot, pkgDir));
		try {
			const server = await createServer({
				server: { middlewareMode: true, watch: null },
				logLevel: 'silent'
			});
			servers.set(pkgDir, server);
			return server;
		} finally {
			process.chdir(prev);
		}
	}

	return {
		async renderComponent(pkgDir, relSource, props) {
			const server = await getServer(pkgDir);
			const { render } = await server.ssrLoadModule('svelte/server');
			const mod = await server.ssrLoadModule(relSource);
			return render(mod.default, { props });
		},
		async makeSnippet(pkgDir, html) {
			const server = await getServer(pkgDir);
			const { createRawSnippet } = await server.ssrLoadModule('svelte');
			return createRawSnippet(() => ({ render: () => html }));
		},
		async close() {
			for (const server of servers.values()) await server.close();
			servers.clear();
		}
	};
}

function parseSimpleSelectProps(row: LockedRow): Record<string, unknown> | null {
	const text = `${row.arrange}; ${row.call}`;
	const labelMatch = /label\s*[:=]?\s*'([^']*)'/i.exec(text);
	if (!labelMatch) return null;
	const props: Record<string, unknown> = { label: labelMatch[1] };
	const displayMatch = /display\s*[:=]?\s*'([^']*)'/i.exec(text);
	if (displayMatch) props.display = displayMatch[1];
	const titleMatch = /\btitle\s+'([^']*)'/i.exec(row.arrange);
	if (titleMatch) props.title = titleMatch[1];
	if (/\bdisabled\s+true\b/i.test(text)) props.disabled = true;
	if (/\bcompact\s+true\b/i.test(text)) props.compact = true;
	if (/\bexpanded\s+true\b/i.test(text)) props.expanded = true;
	return props;
}

function checkSelectAssertion(root: HtmlNode, row: LockedRow): string | null {
	const select = queryOne(root, 'select');
	const wrapper = queryOne(root, '.report-select');
	if (!select || !wrapper) return 'Missing <select> or .report-select in SSR output.';
	const a = row.assert;

	if (a.includes("aria-label is 'Sort'") && select.attrs['aria-label'] !== 'Sort') {
		return `aria-label was ${JSON.stringify(select.attrs['aria-label'])}, expected 'Sort'.`;
	}
	if (a.includes('select.disabled is false') && 'disabled' in select.attrs) {
		return 'Expected select.disabled false, but disabled attribute was present.';
	}
	if (a.includes('select.disabled is true') && !('disabled' in select.attrs)) {
		return 'Expected select.disabled true, but disabled attribute was absent.';
	}
	if (a.includes("classList.contains('compact') is false") && hasClass(wrapper, 'compact')) {
		return 'Expected compact class to be absent.';
	}
	if (a.includes("classList.contains('disabled') is true") && !hasClass(wrapper, 'disabled')) {
		return 'Expected disabled class on .report-select.';
	}
	if (a.includes("select.hasAttribute('size') is false") && 'size' in select.attrs) {
		return 'Expected size attribute to be absent.';
	}
	const countMatch = /\.report-select-value count is (\d+)/.exec(a);
	if (countMatch) {
		const actual = queryAll(root, '.report-select-value').length;
		if (actual !== Number(countMatch[1])) {
			return `.report-select-value count was ${actual}, expected ${countMatch[1]}.`;
		}
	}
	const valTextMatch = /\.report-select-value textContent is '([^']*)'/.exec(a);
	if (valTextMatch) {
		const el = queryOne(root, '.report-select-value');
		const actual = el ? nodeText(el) : null;
		if (actual !== valTextMatch[1]) {
			return `.report-select-value text was ${JSON.stringify(actual)}, expected ${JSON.stringify(valTextMatch[1])}.`;
		}
	}
	const titleMatch = /select title attribute is '([^']*)'/.exec(a);
	if (titleMatch && select.attrs.title !== titleMatch[1]) {
		return `select title was ${JSON.stringify(select.attrs.title)}, expected ${JSON.stringify(titleMatch[1])}.`;
	}
	return null;
}

export async function checkPlainNodeRenderRow(
	unitId: string,
	row: LockedRow,
	componentSourcePath: string,
	host: SsrHost
): Promise<RowShadowResult | null> {
	if ((row.evidence?.lane ?? 'node') !== 'node') return null;

	if (unitId === 'reports.component.select' && componentSourcePath.endsWith('Select.svelte')) {
		const props = parseSimpleSelectProps(row);
		if (!props) return null;
		props.children = await host.makeSnippet(
			'packages/reports',
			'<option value="">None</option><option value="a">A</option>'
		);
		const out = await host.renderComponent(
			'packages/reports',
			'/src/components/shared-primitives/Select.svelte',
			props
		);
		const root = parseHtml(out.body);
		const err = checkSelectAssertion(root, row);
		if (err) {
			return {
				unitId,
				caseId: row.caseId,
				lane: 'node',
				verdict: 'refused',
				stage: 'assertion',
				reason: err
			};
		}
		return {
			unitId,
			caseId: row.caseId,
			lane: 'node',
			verdict: 'proven',
			reason: 'ssr-render: verified Select SSR attributes/classes/text against locked row.'
		};
	}

	if (unitId === 'reports.component.shared-primitives-compare-panes') {
		return checkComparePanesRow(row, host);
	}

	const videoOrConfig = await checkVideoNavAndEvidenceRow(unitId, row, host);
	if (videoOrConfig) return videoOrConfig;

	return null;
}
