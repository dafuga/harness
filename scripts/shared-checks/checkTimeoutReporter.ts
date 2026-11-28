// @harness-uid u_sbz3zzk4fx
import { writeFileSync } from 'node:fs';
import type { ReportTask } from './checkTimeoutReporter.types';

/** Vitest's JSON reporter omits run-level errors. Include those in the retry decision. */
export default class CheckTimeoutReporter {
	onFinished(files: ReportTask[] = [], errors: Array<{ message?: string }> = []): void {
		const destination = process.env.HARNESS_RESOURCE_CHECK_TIMEOUT_RESULT;
		if (destination) writeFileSync(destination, String(onlyVitestTimeouts(files, errors)));
	}
}

export function onlyVitestTimeouts(
	files: ReportTask[],
	errors: Array<{ message?: string }>
): boolean {
	const failures = [
		...errors.map((error) => error.message ?? ''),
		...files.flatMap(failedMessages)
	];
	return (
		failures.length > 0 &&
		failures.every((message) => /^(?:Test|Hook) timed out in \d+\s*ms\b/.test(message))
	);
}

function failedMessages(task: ReportTask): string[] {
	const messages = [
		...(task.result?.errors ?? []).map((error) => error.message ?? ''),
		...(task.tasks ?? []).flatMap(failedMessages)
	];
	if (task.result?.state === 'fail' && !messages.length) messages.push('');
	return messages;
}
