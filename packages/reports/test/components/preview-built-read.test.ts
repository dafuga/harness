import { describe, expect, test } from 'vitest';
import { loadPreviewBuilt } from '../../src/components/projects-sessions/hub-home/previewBuiltRead';

function makePart(id: string, kind: 'page' | 'component', matchPercent: number) {
	return {
		id,
		kind,
		group: 'Hub',
		status: 'built-matching',
		connected: true,
		connectionNote: null,
		build: null,
		matchPercent,
		comparisonStatus: 'compared',
		comparisonNote: null,
		testRun: null,
		percentBuilt: 100,
		builtParts: 1,
		totalParts: 1,
		stillToBuild: []
	};
}

function makeResponse(overrides: Record<string, unknown> = {}) {
	return {
		project: 'harness',
		commit: 'a862e791234567890abcdef1234567890abcdef1',
		branch: 'main',
		totalParts: 2,
		builtParts: 2,
		connectedParts: 2,
		notConnectedParts: 0,
		percentBuilt: 100,
		matchPercent: 95,
		comparisonStatus: 'compared',
		comparisonNote: null,
		parts: [makePart('HomePage', 'page', 95), makePart('HomePageHeader', 'component', 98)],
		...overrides
	};
}

function mockFetch(payload: Record<string, unknown>): typeof fetch {
	return (async () => Response.json(payload)) as unknown as typeof fetch;
}

describe('loadPreviewBuilt', () => {
	test('sets commitState to main only when the branch is main, otherwise null', async () => {
		const onMain = await loadPreviewBuilt(
			'harness',
			'HomePage',
			mockFetch(makeResponse({ branch: 'main' }))
		);
		expect(onMain.commitState).toEqual({ state: 'main' });

		const onFeature = await loadPreviewBuilt(
			'harness',
			'HomePage',
			mockFetch(makeResponse({ branch: 'feat/demo' }))
		);
		expect(onFeature.commitState).toBeNull();
		expect(onFeature.commit?.branch).toBe('feat/demo');

		const noBranch = await loadPreviewBuilt(
			'harness',
			'HomePage',
			mockFetch(makeResponse({ branch: null }))
		);
		expect(noBranch.commitState).toBeNull();
	});

	test('matches parts by exact id only and never falls back to substring matching', async () => {
		const partial = await loadPreviewBuilt('harness', 'Home', mockFetch(makeResponse()));
		expect(partial.build).toBeNull();
		expect(partial.test).toBeNull();

		const exact = await loadPreviewBuilt('harness', 'homepage', mockFetch(makeResponse()));
		expect(exact.build?.partId).toBe('HomePage');
	});
});
