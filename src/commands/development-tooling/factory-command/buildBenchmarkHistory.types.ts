// @harness-uid u_kw7hf3onif
import type {
	BenchmarkManifestModule,
	BuildBenchmarkModuleInput,
	BuildTargetMetrics,
	E2eHistoryRowV1
} from './buildBenchmark.types';

export interface HistoryBundleMatch {
	commit: string | null;
	pageId: string;
	suite?: string;
	device?: E2eHistoryRowV1['device'];
	modules?: BenchmarkManifestModule[];
}

export interface HistoryBundleResult {
	matchedPageRows: number;
	pageMetrics: BuildTargetMetrics | null;
	modules: BuildBenchmarkModuleInput[];
}
