// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractDesignSections, type EyeReviewExpectation } from './factoryRunUiEyeChecks';
import { planFilterRuleIssues, resolvePlanFilterRules, type UiFilterRule } from './uiWiringFilterRules';

export type ViewportName = 'desktop' | 'tablet' | 'phone';
export type ViewportDesignSpecs = Partial<Record<ViewportName, EyeReviewExpectation>>;

function readPinnedText(root: string, commit: string | undefined, rel: string): string | undefined {
	if (commit && /^[0-9a-f]{7,64}$/i.test(commit)) {
		try {
			return execFileSync('git', ['show', `${commit}:${rel}`], {
				cwd: root,
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'ignore']
			});
		} catch {
			// Fall back to worktree file if not in commit.
		}
	}
	const full = join(root, rel);
	return existsSync(full) ? readFileSync(full, 'utf8') : undefined;
}

function candidateDesignNames(part: string, planPath?: string): string[] {
	const names = new Set<string>();
	if (part.trim()) names.add(part.trim());
	if (typeof planPath === 'string') {
		const m = /output\/build-plans\/([^/]+)\//.exec(planPath);
		if (m?.[1]) names.add(m[1]);
	}
	if (/^Hub(.+)Page$/.test(part)) names.add(part.replace(/^Hub/, '').replace(/Page$/, ''));
	return [...names];
}

export function viewportNameForWidth(width: number): ViewportName {
	if (width <= 640) return 'phone';
	if (width <= 1024) return 'tablet';
	return 'desktop';
}

/** Load per-viewport approved design expectations from planCommit (or worktree) for hard DOM eye checks. */
export function loadApprovedDesignSpecs(
	root: string,
	planCommit: unknown,
	part: string,
	planPath?: unknown
): ViewportDesignSpecs | undefined {
	const commit = typeof planCommit === 'string' && planCommit.trim() ? planCommit.trim() : undefined;
	const isShell = part.endsWith('Shell');
	let manifestText: string | undefined;
	for (const name of candidateDesignNames(part, typeof planPath === 'string' ? planPath : undefined)) {
		manifestText = readPinnedText(root, commit, `designs/pages/${name}.json`);
		if (manifestText) break;
	}
	if (!manifestText) return undefined;
	let parsed: { artboards?: Array<{ viewport?: string; path?: string; state?: string; component?: string }> };
	try {
		parsed = JSON.parse(manifestText);
	} catch {
		return undefined;
	}
	const artboards = Array.isArray(parsed.artboards) ? parsed.artboards : [];
	const specs: ViewportDesignSpecs = {};
	for (const vp of ['desktop', 'tablet', 'phone'] as const) {
		const board = artboards.find((b) => b.viewport === vp && !b.state && !b.component && typeof b.path === 'string');
		if (!board?.path) continue;
		const html = readPinnedText(root, commit, board.path);
		if (!html) continue;
		if (isShell) {
			specs[vp] = { ...extractDesignSections(html), componentKind: 'shell', requireActiveNav: true };
		} else {
			const mainMatch = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html);
			if (mainMatch) specs[vp] = extractDesignSections(mainMatch[1]);
		}
	}
	return Object.keys(specs).length ? specs : undefined;
}

/** Load resolved local filter rules from the pinned ui-wiring-plan.json; fail loudly if planPath is unreadable, invalid JSON, or has unmapped filters. */
export function loadApprovedFilterRules(
	root: string,
	planCommit: unknown,
	planPath?: unknown
): UiFilterRule[] {
	if (typeof planPath !== 'string' || !planPath.trim()) return [];
	const rel = planPath.trim();
	const commit = typeof planCommit === 'string' && planCommit.trim() ? planCommit.trim() : undefined;
	const raw = readPinnedText(root, commit, rel);
	if (!raw) {
		throw Object.assign(
			new Error(`Filter rules check failed: missing plan file "${rel}"`),
			{ code: 'PART_REVIEW_FAILED', stage: 'render' }
		);
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw Object.assign(
			new Error(`Filter rules check failed: invalid JSON in "${rel}"`),
			{ code: 'PART_REVIEW_FAILED', stage: 'render' }
		);
	}
	const obj =
		parsed && typeof parsed === 'object' && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: undefined;
	const planObj = (
		obj?.uiWiring && typeof obj.uiWiring === 'object' && !Array.isArray(obj.uiWiring)
			? obj.uiWiring
			: obj
	) as Parameters<typeof resolvePlanFilterRules>[0];
	const ruleIssues = planFilterRuleIssues(planObj);
	if (ruleIssues.length) {
		throw Object.assign(
			new Error(`Filter rules check failed: ${ruleIssues.join('; ')}`),
			{ code: 'PART_REVIEW_FAILED', stage: 'render' }
		);
	}
	return resolvePlanFilterRules(planObj);
}
