import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DesignMatchPartReport } from './factoryRunUiDesignDiff.types';
import { persistDesignMatchReports } from './factoryRunUiDesignMatchStore';

/** The approved plan's own name, or nothing when the plan records none. */
function planTitleOf(planDir: string): string | undefined {
	try {
		const { name } = JSON.parse(readFileSync(join(planDir, 'plan.json'), 'utf8'));
		return typeof name === 'string' && /^[\w .-]{1,80}$/.test(name) ? name : undefined;
	} catch {
		return undefined;
	}
}

/** Marks every part of one build with the same opaque id and plan title, then saves them. */
export function saveBuildDesignReports(
	params: { root: string; outDir: string },
	planDir: string,
	reports: DesignMatchPartReport[]
) {
	const seed = params.outDir + '\0' + (reports[0]?.recordedAt ?? '');
	const buildId = createHash('sha256').update(seed).digest('hex').slice(0, 12);
	const planTitle = planTitleOf(planDir);
	for (const report of reports) Object.assign(report, { buildId, ...(planTitle && { planTitle }) });
	return persistDesignMatchReports(params.root, params.outDir, reports);
}
