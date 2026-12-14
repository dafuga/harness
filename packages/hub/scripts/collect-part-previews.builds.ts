import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { compile } from 'svelte/compiler';
import {
	collectReceiptPathsUnder,
	parseVerifiedReceipt
} from '../../../src/commands/development-tooling/factory-command/v7PreviewReceipt';
import type { AcceptedBuildEntry } from './collect-part-previews.types';

export function loadAcceptedBuilds(
	root: string,
	buildsDir: string,
	deployMdPath: string,
	acceptedLists: readonly string[]
): Map<string, AcceptedBuildEntry> {
	const map = new Map<string, AcceptedBuildEntry>();
	const homeFallbackDir = join(buildsDir, '014534', 'Home');
	if (existsSync(join(homeFallbackDir, 'run-receipt.json'))) {
		map.set('Home', { pageKey: 'Home', pageDir: homeFallbackDir, runId: '014534' });
	}
	const resolvedDeploy = resolve(root, deployMdPath);
	if (existsSync(resolvedDeploy)) {
		for (const line of readFileSync(resolvedDeploy, 'utf8').split(/\r?\n/)) {
			if (!line.startsWith('|')) continue;
			const cols = line.split('|').map((c) => c.trim());
			if (cols.length < 8) continue;
			const pageKey = cols[1];
			const status = cols[3];
			const receiptPath = cols[7];
			if (status !== 'PASSED' || !receiptPath || !receiptPath.endsWith('run-receipt.json')) continue;
			if (!existsSync(receiptPath)) continue;
			const pageDir = dirname(receiptPath);
			const m = /builds\/(\d{6})\//.exec(receiptPath);
			map.set(pageKey, { pageKey, pageDir, runId: m?.[1] ?? 'accepted' });
		}
	}
	for (const listPath of acceptedLists) {
		const resolvedList = resolve(root, listPath);
		if (!existsSync(resolvedList)) continue;
		for (const raw of readFileSync(resolvedList, 'utf8').split(/\r?\n/)) {
			const line = raw.trim();
			if (!line || line.startsWith('#')) continue;
			const parts = line.split(/\s+/);
			if (parts.length < 2) continue;
			const [pageKey, rawRun, commit] = parts;
			const runMatch = /^(\d{6})(?:\/(.+))?$/.exec(rawRun);
			if (!runMatch) continue;
			const runId = runMatch[1];
			const pageDir = runMatch[2] ? join(buildsDir, rawRun) : join(buildsDir, runId, pageKey);
			if (!existsSync(join(pageDir, 'run-receipt.json'))) continue;
			map.set(pageKey, { pageKey, pageDir, runId, ...(commit ? { commit } : {}) });
		}
	}
	return map;
}

/**
 * Resolve the proof-artifacts directory for a receipt, preferring the retaken
 * `<build>/proof-artifacts-topleft` sidecar when its `index.json` `bundleSha256`
 * matches the accepted bundle hash; otherwise falls back to `proof-artifacts`.
 */
export function resolveProofDirForReceipt(receiptPath: string, acceptedHash?: string): string {
	const want = (acceptedHash ?? '').trim().toLowerCase();
	const checkSidecar = (dir: string): string | null => {
		const sidecar = join(dir, 'proof-artifacts-topleft');
		const indexPath = join(sidecar, 'index.json');
		if (!want || want.length < 8 || !existsSync(indexPath)) return null;
		try {
			const idx = JSON.parse(readFileSync(indexPath, 'utf8')) as { bundleSha256?: string };
			const got = (idx.bundleSha256 ?? '').trim().toLowerCase();
			if (got.length >= 8 && (got.startsWith(want) || want.startsWith(got))) return sidecar;
		} catch {
			return null;
		}
		return null;
	};
	let curDir = dirname(receiptPath);
	let fallback = '';
	while (true) {
		const sidecar = checkSidecar(curDir);
		if (sidecar) return sidecar;
		const candidate = join(curDir, 'proof-artifacts');
		if (!fallback && existsSync(candidate)) fallback = candidate;
		if (!basename(curDir).startsWith('resume-')) break;
		const parent = dirname(curDir);
		if (parent === curDir) break;
		curDir = parent;
	}
	return fallback;
}

export function loadAcceptedBundleFiles(build: AcceptedBuildEntry, out: Record<string, unknown>) {
	const passedReceipts = collectReceiptPathsUnder(build.pageDir)
		.map((p) => {
			try {
				return parseVerifiedReceipt(build.pageKey, p, build.runId, true);
			} catch {
				return null;
			}
		})
		.filter((r): r is NonNullable<typeof r> => Boolean(r))
		.sort((a, b) => b.mtimeMs - a.mtimeMs);
	const chosen =
		(build.commit
			? passedReceipts.find((r) => r.codeSha256.toLowerCase().startsWith(build.commit!.toLowerCase()))
			: null) ?? passedReceipts[0];
	if (chosen?.files?.length) return chosen.files;
	const actions = Array.isArray(out.actions) ? out.actions : [];
	const modAct = [...actions]
		.reverse()
		.find((a: { stepId?: string; request?: { part?: string } }) => a.stepId === 'run-module-unit-tests' && a.request?.part);
	return modAct ? ((JSON.parse(modAct.request.part).files ?? []) as Array<{ path: string; content: string }>) : [];
}

export function ensurePageHeadingModule(
	root: string,
	accepted: Map<string, AcceptedBuildEntry>,
	modules: Map<string, string>
): void {
	const phRel = 'packages/reports/src/built/components/PageHeading.svelte';
	if (modules.has('/' + phRel)) return;
	let phSrc = existsSync(join(root, phRel)) ? readFileSync(join(root, phRel), 'utf8') : '';
	if (!phSrc) {
		const phBuild = accepted.get('PageHeading');
		if (phBuild && existsSync(join(phBuild.pageDir, 'stdout.json'))) {
			const phOut = JSON.parse(readFileSync(join(phBuild.pageDir, 'stdout.json'), 'utf8'));
			const phAct = [...(phOut.actions ?? [])]
				.reverse()
				.find((a: { stepId?: string; request?: { part?: string } }) => a.stepId === 'run-module-unit-tests' && a.request?.part);
			const phFiles: Array<{ path: string; content: string }> = phAct ? JSON.parse(phAct.request.part).files ?? [] : [];
			phSrc = phFiles.find((f) => f.path === phRel)?.content ?? '';
		}
	}
	if (phSrc) {
		modules.set('/' + phRel, compile(phSrc, { filename: phRel, modernAst: true, css: 'injected' }).js.code);
	}
}
