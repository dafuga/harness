// @harness-uid u_kw7hf3onif
import type { BenchmarkMeasurementRequestV1, BenchmarkTelemetryV1 } from './buildBenchmark.types';
import type { IsolatedCliExecutor } from './buildBenchmarkExec.types';

export type BenchmarkMeasureFn = (
	req: BenchmarkMeasurementRequestV1
) => Promise<BenchmarkTelemetryV1 | unknown>;

export interface BenchmarkRunnerDeps {
	measure?: BenchmarkMeasureFn;
	historyDir?: string;
	execCli?: IsolatedCliExecutor;
}
