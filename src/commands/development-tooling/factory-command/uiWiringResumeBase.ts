import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';

export type ResumeCodeBaseOrigin = 'explicit-base' | 'auto-best-rejected';

export type ResumeCodeBaseInfo = {
	base: string;
	codeSha256: string;
	origin: ResumeCodeBaseOrigin;
	initialFindings: number;
};

export type ResolvedResumeCodeBase = ResumeCodeBaseInfo & {
	bundleJson: string;
	issues: string[];
};

function sha256(text: string): string {
	return createHash('sha256').update(text).digest('hex');
}

export function loadRejectedFolderBundle(dir: string): { bundleJson: string; codeSha256: string; fileCount: number } {
	const files: Array<{ path: string; content: string }> = [];
	const walk = (cur: string, rel: string) => {
		for (const entry of readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
			const full = join(cur, entry.name);
			const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
			if (entry.isDirectory()) walk(full, nextRel);
			else if (entry.isFile()) files.push({ path: nextRel, content: readFileSync(full, 'utf8') });
		}
	};
	walk(dir, '');
	const bundleJson = JSON.stringify({ files });
	return { bundleJson, codeSha256: sha256(bundleJson), fileCount: files.length };
}

function extractPlanShaFromReceipt(receiptPath: string): string | undefined {
	try {
		const r = JSON.parse(readFileSync(receiptPath, 'utf8')) as Record<string, unknown>;
		const resumed = r.resumed as { verifiedHashes?: { planSha256?: string } } | undefined;
		if (typeof resumed?.verifiedHashes?.planSha256 === 'string') return resumed.verifiedHashes.planSha256;
		const hashes = r.verifiedHashes as { planSha256?: string } | undefined;
		if (typeof hashes?.planSha256 === 'string') return hashes.planSha256;
		if (typeof r.planSha256 === 'string') return r.planSha256;
		const actions = Array.isArray(r.actions) ? (r.actions as Array<{ request?: Record<string, unknown> }>) : [];
		for (const a of actions) {
			if (typeof a?.request?.planSha256 === 'string') return a.request.planSha256;
		}
	} catch {
		/* ignore malformed receipt */
	}
	return undefined;
}

export function readPlanShaForBaseDir(baseDir: string): string | undefined {
	let cur = resolve(baseDir);
	for (let depth = 0; depth < 4; depth += 1) {
		const resumeStatePath = join(cur, 'resume-state.json');
		if (existsSync(resumeStatePath)) {
			try {
				const st = JSON.parse(readFileSync(resumeStatePath, 'utf8')) as {
					hashes?: { planSha256?: string };
					bag?: { planSha256?: string };
				};
				const found = st.hashes?.planSha256 ?? st.bag?.planSha256;
				if (typeof found === 'string' && found) return found;
			} catch {
				/* ignore */
			}
		}
		const receiptPath = join(cur, 'run-receipt.json');
		if (existsSync(receiptPath)) {
			const found = extractPlanShaFromReceipt(receiptPath);
			if (found) return found;
		}
		const parent = dirname(cur);
		if (parent === cur) break;
		cur = parent;
	}
	return undefined;
}

export async function resolveResumeCodeBase(params: {
	baseDir?: string;
	resumeSourceOutDir?: string;
	expectedPlanSha256?: string;
	validate: (bundleJson: string) => Promise<string[]>;
}): Promise<ResolvedResumeCodeBase | undefined> {
	if (params.baseDir) {
		const abs = resolve(params.baseDir);
		if (!existsSync(abs) || !statSync(abs).isDirectory()) {
			throw new ExpectedCliError(`Cannot use --base ${params.baseDir}: folder does not exist.`);
		}
		const basePlanSha = readPlanShaForBaseDir(abs);
		if (params.expectedPlanSha256) {
			if (!basePlanSha) {
				throw new ExpectedCliError(
					`Cannot use --base ${params.baseDir}: unable to verify planSha256 for this attempt folder (expected ${params.expectedPlanSha256.slice(0, 12)}).`
				);
			}
			if (basePlanSha !== params.expectedPlanSha256) {
				throw new ExpectedCliError(
					`Cannot use --base ${params.baseDir}: planSha256 mismatch (base ${basePlanSha.slice(0, 12)} != current ${params.expectedPlanSha256.slice(0, 12)}).`
				);
			}
		}
		const loaded = loadRejectedFolderBundle(abs);
		if (loaded.fileCount === 0) {
			throw new ExpectedCliError(`Cannot use --base ${params.baseDir}: folder contains no files.`);
		}
		const issues = await params.validate(loaded.bundleJson);
		return {
			base: abs,
			codeSha256: loaded.codeSha256,
			origin: 'explicit-base',
			initialFindings: issues.length,
			bundleJson: loaded.bundleJson,
			issues
		};
	}
	if (!params.resumeSourceOutDir) return undefined;
	const rejectedRoot = join(resolve(params.resumeSourceOutDir), 'rejected');
	if (!existsSync(rejectedRoot) || !statSync(rejectedRoot).isDirectory()) return undefined;
	const attemptDirs = readdirSync(rejectedRoot, { withFileTypes: true })
		.filter((d) => d.isDirectory() && /^\d+$/.test(d.name))
		.sort((a, b) => Number(a.name) - Number(b.name));
	let best: ResolvedResumeCodeBase | undefined;
	for (const d of attemptDirs) {
		const abs = join(rejectedRoot, d.name);
		const loaded = loadRejectedFolderBundle(abs);
		if (loaded.fileCount === 0) continue;
		const issues = await params.validate(loaded.bundleJson);
		if (!best || issues.length <= best.initialFindings) {
			best = {
				base: abs,
				codeSha256: loaded.codeSha256,
				origin: 'auto-best-rejected',
				initialFindings: issues.length,
				bundleJson: loaded.bundleJson,
				issues
			};
		}
	}
	return best;
}
