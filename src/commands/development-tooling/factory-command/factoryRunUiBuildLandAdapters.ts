// @harness-uid u_kw7hf3onif
import { includeLandPhases } from '../../../utils/development-tooling/buildTiming';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DesignMatchPartReport } from './factoryRunUiDesignDiff.types';
import type { BuildLandingSummary } from './factoryRunUiBuildLand';

export function ensureBuildPr(root: string, branch: string, title: string, body: string) {
	try {
		const raw = execFileSync(
			'gh',
			['pr', 'list', '--head', branch, '--state', 'open', '--json', 'number,url'],
			{ cwd: root, encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] }
		).trim();
		const parsed = JSON.parse(raw || '[]') as Array<{ number?: number; url?: string }>;
		if (parsed[0]?.number && parsed[0]?.url)
			return { number: parsed[0].number, url: parsed[0].url };
		const url = execFileSync(
			'gh',
			['pr', 'create', '--head', branch, '--title', title, '--body', body],
			{ cwd: root, encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] }
		).trim();
		const match = /\/pull\/(\d+)/.exec(url);
		return match ? { number: Number(match[1]), url } : null;
	} catch {
		return null;
	}
}

export function invokeHarnessLand(root: string, prNumber: number, item?: string) {
	const args = ['run', 'src/cli/index.ts', 'land', String(prNumber), '--pr-diff', '--json'];
	if (item) args.push('--item', item);
	try {
		const output = execFileSync('bun', args, {
			cwd: root,
			encoding: 'utf8',
			timeout: 300_000,
			env: { ...process.env, HARNESS_BUILD_LAND_TIMING: '1' },
			stdio: ['ignore', 'pipe', 'pipe']
		}).trim();
		includeLandPhases(output);
		return { ok: true, output };
	} catch (error) {
		return { ok: false, output: error instanceof Error ? error.message : 'harness land failed' };
	}
}

export function runTrackerCli(root: string, args: string[]): boolean {
	try {
		execFileSync('tracker', args, {
			cwd: root,
			encoding: 'utf8',
			timeout: 15_000,
			stdio: ['ignore', 'pipe', 'pipe']
		});
		return true;
	} catch {
		return false;
	}
}

function mergeLandingFields(entry: Record<string, unknown>, landing: BuildLandingSummary) {
	return {
		...entry,
		needsReview: landing.needsReview,
		reviewSummary: landing.reviewSummary,
		prNumber: landing.prNumber ?? null,
		prUrl: landing.prUrl ?? null,
		branch: landing.branch ?? null,
		manualLandCommand: landing.manualLandCommand ?? null
	};
}

export function persistLandingIntoHubStore(
	root: string,
	parts: DesignMatchPartReport[],
	landing: BuildLandingSummary
): void {
	const cacheDir = join(root, '.cache', 'harness', 'design-match');
	const indexPath = join(cacheDir, 'index.json');
	if (!parts.length || !existsSync(indexPath)) return;
	try {
		const parsed = JSON.parse(readFileSync(indexPath, 'utf8')) as {
			schemaVersion: number;
			parts?: Record<string, Record<string, unknown>>;
		};
		if (!parsed.parts) return;
		for (const p of parts) {
			if (parsed.parts[p.part])
				parsed.parts[p.part] = mergeLandingFields(parsed.parts[p.part], landing);
		}
		mkdirSync(cacheDir, { recursive: true });
		writeFileSync(
			indexPath,
			`${JSON.stringify({ ...parsed, updatedAt: new Date().toISOString() }, null, '\t')}\n`
		);
	} catch {
		/* Best-effort Hub cache update. */
	}
}
