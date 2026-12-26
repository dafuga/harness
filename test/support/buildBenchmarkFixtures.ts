import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const SHA = 'a'.repeat(40);
export const OTHER_SHA = 'b'.repeat(40);
export const PLAN_SHA = '1'.repeat(40);
export const WAVE_SHA = '2'.repeat(40);
export const ISO = '2026-12-20T15:00:00Z';

export const FULL_PAGE = {
	loadMs: 800,
	renderMs: 200,
	bundleBytes: 20000,
	transferBytes: 8000,
	decodedBytes: 20000,
	requestCount: 4,
	ttfbMs: 100,
	fcpMs: 300,
	lcpMs: 600,
	interactionMs: 40,
	callMs: 50
};

export const FULL_MOD = {
	renderMs: 100,
	bundleBytes: 10000,
	transferBytes: 4000,
	decodedBytes: 10000,
	callMs: 25
};

export const historyRow = (over: Record<string, unknown> = {}) => ({
	version: 1,
	runId: 'r1',
	commit: SHA,
	pageId: 'ProjectsPage',
	device: 'desktop',
	width: 1440,
	height: 900,
	recordedAt: ISO,
	ttfbMs: 120,
	fcpMs: 300,
	lcpMs: 700,
	interactionMs: 50,
	loadMs: 900,
	renderMs: 150,
	bundleBytes: 18000,
	transferBytes: 7000,
	decodedBytes: 18000,
	requestCount: 3,
	calls: [{ kind: 'factory', name: 'readParts', durationMs: 20 }],
	...over
});

export const approvedPagePlan = {
	schemaVersion: 1,
	name: 'ProjectsPage',
	parts: ['Header', 'List', 'SharedPill'],
	sections: [
		{ id: 'Header', path: 'packages/hub/src/Header.svelte' },
		{ id: 'List', path: 'packages/hub/src/List.svelte', sharedDependencies: ['SharedPill'] }
	],
	shared: [{ name: 'SharedPill', path: 'packages/reports/src/SharedPill.svelte' }]
};

export const cardPlan = {
	schemaVersion: 1,
	name: 'CardPage',
	parts: ['card'],
	shared: [],
	sections: [{ id: 'card', path: 'src/Card.svelte', content: 'Card' }]
};

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export function commitCardPlan(root: string, git: (...args: string[]) => string) {
	const branch = 'build/bench42';
	const bytes = JSON.stringify(cardPlan);
	mkdirSync(join(root, 'plan'));
	writeFileSync(join(root, 'plan/plan.json'), bytes);
	git('add', 'plan');
	git('commit', '-qm', 'plan');
	const planCommit = git('rev-parse', 'HEAD');
	const pin = {
		item: 'bench42',
		name: 'CardPage',
		target: 'page',
		branch,
		parts: ['card'],
		mode: 'create',
		from: planCommit,
		approvedPlan: cardPlan,
		planPath: 'plan/plan.json',
		planCommit,
		planSha256: sha256(bytes)
	};
	return { pin, planCommit, branch, sha256 };
}

export const fullTelemetry = (req: {
	commit: string;
	pageId: string;
	modules: Array<{ targetId: string; sourcePath?: string }>;
}) => ({
	version: 1,
	commit: req.commit,
	pageId: req.pageId,
	isolated: true,
	pageMetrics: FULL_PAGE,
	modules: req.modules.map((m) => ({
		targetId: m.targetId,
		sourcePath: m.sourcePath,
		metrics: FULL_MOD
	}))
});

export const pr2696Row = (commit: string, pageId: string, over: Record<string, unknown> = {}) => {
	const { callMs: _c, ...fields } = over;
	void _c;
	return historyRow({
		commit,
		pageId,
		calls: [{ kind: 'api', name: 'api/projects/:id/plans', durationMs: 18 }],
		...fields
	});
};

export const rawPr2696Row = (commit: string, pageId: string) => {
	const { loadMs: _l, renderMs: _r, bundleBytes: _b, ...rest } = pr2696Row(commit, pageId);
	return (void [_l, _r, _b], rest);
};
