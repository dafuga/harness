// @harness-uid u_sbz3zzk4fx
export interface ReportTask {
	result?: { state?: string; errors?: Array<{ message?: string }> };
	tasks?: ReportTask[];
}
