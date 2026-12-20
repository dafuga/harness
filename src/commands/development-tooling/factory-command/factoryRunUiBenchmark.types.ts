// @harness-uid u_kw7hf3onif
import type {
	BenchmarkInvocationRecord,
	BuildBenchmarkModuleInput,
	BuildBenchmarkResultV1,
	BuildBenchmarkSource,
	BuildTargetMetrics
} from './buildBenchmark.types';

export interface VerifiedEvidence {
	source: BuildBenchmarkSource;
	pageMetrics: Partial<BuildTargetMetrics>;
	modules: BuildBenchmarkModuleInput[];
	device: BuildBenchmarkResultV1['device'];
	invocation?: BenchmarkInvocationRecord;
}
