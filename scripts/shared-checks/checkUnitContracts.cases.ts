import { test } from 'vitest';
import { unitJobs, runContract } from './checkUnitJobs';
const root = process.cwd();
for (const job of unitJobs(root)) {
	if (!job.shot) test.concurrent(job.id, () => runContract(root, job));
}
