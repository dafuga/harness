import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PartDesignMatchSummary } from './readPartBuilt.types';
import {
	designReportIndexSchema,
	toDesignReportSummary
} from '../factories/UIBuildFactory.readReport';

const MAX_STORE_BYTES = 512_000;

/** Reads persisted per-part build design-match round summaries from `.cache/harness/design-match/index.json`. */
export function readDesignMatchReports(root?: string): Map<string, PartDesignMatchSummary> {
	const out = new Map<string, PartDesignMatchSummary>();
	if (!root) return out;
	const indexPath = join(root, '.cache', 'harness', 'design-match', 'index.json');
	if (!existsSync(indexPath)) return out;
	try {
		const stat = lstatSync(indexPath);
		if (!stat.isFile() || stat.size > MAX_STORE_BYTES) return out;
		const parsed = designReportIndexSchema.safeParse(JSON.parse(readFileSync(indexPath, 'utf8')));
		if (!parsed.success) return out;
		for (const [part, report] of Object.entries(parsed.data.parts)) {
			out.set(part, toDesignReportSummary(report));
		}
	} catch {
		return out;
	}
	return out;
}

export function resolveDesignMatchMap(
	root?: string,
	reports?: ReadonlyMap<string, PartDesignMatchSummary> | readonly PartDesignMatchSummary[]
): Map<string, PartDesignMatchSummary> {
	if (!reports) return readDesignMatchReports(root);
	if (Array.isArray(reports)) return new Map(reports.map((r) => [r.part, r]));
	return new Map(reports as ReadonlyMap<string, PartDesignMatchSummary>);
}
