import { nodeText, parseHtml, queryAll, queryOne } from './htmlQuery';
import type { SsrHost } from './nodeRenderCheck';
import type { LockedRow, RowShadowResult } from './shadowTypes';

function proven(unitId: string, caseId: string, reason: string): RowShadowResult {
	return { unitId, caseId, lane: 'node', verdict: 'proven', reason };
}

function refused(unitId: string, caseId: string, reason: string): RowShadowResult {
	return { unitId, caseId, lane: 'node', verdict: 'refused', stage: 'assertion', reason };
}

async function checkVideoGraphNavRow(
	row: LockedRow,
	host: SsrHost
): Promise<RowShadowResult | null> {
	const unitId = 'reports.component.verification-evidence-video-graph-navigation';
	const rel = '/src/components/verification-evidence/VideoGraphNavigation.svelte';
	if (row.caseId === 'coverage-default-empty') {
		const out = await host.renderComponent('packages/reports', rel, {
			library: { graphs: [], playlists: [] }
		});
		return nodeText(parseHtml(out.body)).includes('No verified graph coverage is attached.')
			? proven(unitId, row.caseId, 'ssr-render: verified default empty coverage note.')
			: refused(unitId, row.caseId, 'Missing default empty coverage note.');
	}
	if (row.caseId === 'single-no-selector') {
		const out = await host.renderComponent('packages/reports', rel, {
			library: { graphs: [], playlists: [{ id: 'a' }] }
		});
		const selects = queryAll(parseHtml(out.body), 'select').length;
		return selects === 0
			? proven(unitId, row.caseId, 'ssr-render: verified 0 select controls for single playlist.')
			: refused(unitId, row.caseId, `Expected 0 selects, got ${selects}.`);
	}
	if (row.caseId === 'coverage-incomplete') {
		const out = await host.renderComponent('packages/reports', rel, {
			library: { graphs: [], playlists: [] },
			coverage: [
				{ graph: 'g', states: 0, edges: 0, clips: 0, complete: false, missing: ['a', 'b'] }
			]
		});
		return nodeText(parseHtml(out.body)).includes('Missing required proof: a, b')
			? proven(unitId, row.caseId, 'ssr-render: verified incomplete coverage missing list.')
			: refused(unitId, row.caseId, 'Missing incomplete coverage text.');
	}
	if (row.caseId === 'discovery-gaps') {
		const out = await host.renderComponent('packages/reports', rel, {
			library: {
				graphs: [],
				playlists: [],
				discoveryGaps: [{ unit: 'u1', reason: 'No route found' }]
			}
		});
		const txt = nodeText(parseHtml(out.body));
		return txt.includes('Page inventory pending') && txt.includes('No route found')
			? proven(unitId, row.caseId, 'ssr-render: verified discovery gaps notice.')
			: refused(unitId, row.caseId, 'Missing discovery gap text.');
	}
	return null;
}

async function checkVideoEvidenceRow(
	row: LockedRow,
	host: SsrHost
): Promise<RowShadowResult | null> {
	const unitId = 'reports.component.verification-evidence-video-evidence';
	const rel = '/src/components/verification-evidence/VideoEvidence.svelte';
	if (row.caseId === 'missing-default-note') {
		const out = await host.renderComponent('packages/reports', rel, {
			item: { title: 'T', missing: true, status: 'passed' },
			assetBase: '/a/'
		});
		const status = queryOne(parseHtml(out.body), '[role=status]');
		return status && nodeText(status).includes('No video was recorded.')
			? proven(unitId, row.caseId, 'ssr-render: verified default missing note in VideoEvidence.')
			: refused(unitId, row.caseId, 'Missing default video note.');
	}
	if (row.caseId === 'no-reference-note') {
		const out = await host.renderComponent('packages/reports', rel, {
			item: { title: 'T', file: 'v.mp4', status: 'passed' },
			assetBase: '/a/'
		});
		return nodeText(parseHtml(out.body)).includes(
			'No attached clip reference is available for frame feedback.'
		)
			? proven(unitId, row.caseId, 'ssr-render: verified no-reference feedback note.')
			: refused(unitId, row.caseId, 'Missing no-reference note.');
	}
	if (row.caseId === 'playback-only-hides') {
		const out = await host.renderComponent('packages/reports', rel, {
			item: { title: 'T', file: 'v.mp4', status: 'passed' },
			assetBase: '/a/',
			playbackOnly: true
		});
		return !nodeText(parseHtml(out.body)).includes('Frame feedback')
			? proven(unitId, row.caseId, 'ssr-render: verified playbackOnly hides frame feedback.')
			: refused(unitId, row.caseId, 'Frame feedback rendered despite playbackOnly=true.');
	}
	return null;
}

export async function checkVideoNavAndEvidenceRow(
	unitId: string,
	row: LockedRow,
	host: SsrHost
): Promise<RowShadowResult | null> {
	if (unitId === 'reports.component.verification-evidence-video-graph-navigation') {
		return checkVideoGraphNavRow(row, host);
	}
	if (unitId === 'reports.component.verification-evidence-video-evidence') {
		return checkVideoEvidenceRow(row, host);
	}
	if (
		unitId === 'reports.component.explorer-ui-config-value-tree' &&
		row.caseId === 'expression-render'
	) {
		const out = await host.renderComponent(
			'packages/reports',
			'/src/components/explorer-ui/ConfigValueTree.svelte',
			{ node: { kind: 'expression', source: 'process.env.X' } }
		);
		const r = parseHtml(out.body);
		const hasExpr = nodeText(r).includes('process.env.X');
		const details = queryAll(r, 'details').length;
		return hasExpr && details === 0
			? proven(
					unitId,
					row.caseId,
					'ssr-render: verified ConfigValueTree expression render with 0 details.'
				)
			: refused(
					unitId,
					row.caseId,
					`Expected expression text and 0 details, got hasExpr=${hasExpr}, details=${details}.`
				);
	}
	return null;
}
