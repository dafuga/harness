import { SourceIndexService } from '../../src/services/development-tooling/source-index-service/SourceIndexService';
import { loadUnits } from '../../src/workflows/development-tooling/load-units/loadUnits';

/** Indexing the whole checkout is most of these suites' time and memory, so it happens once. */
export const indexer = new SourceIndexService();
let pending: ReturnType<typeof loadUnits> | undefined;
export function sharedUnits(): ReturnType<typeof loadUnits> {
	return (pending ??= loadUnits(process.cwd(), undefined, indexer));
}
