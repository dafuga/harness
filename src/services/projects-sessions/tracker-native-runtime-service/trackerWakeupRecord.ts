// @harness-uid u_bl6xl2h4a3

/** Claude's own record of the pending ScheduleWakeup, unless a later call ended the loop. */
export function lastWakeupAt(lines: readonly string[]): number | undefined {
	for (let index = lines.length - 1; index >= 0; index--) {
		const line = lines[index];
		if (!line.includes('"scheduledFor"') && !line.includes('"ScheduleWakeup"')) continue;
		const row = parsed(line);
		if (stopsLoop(row)) return undefined;
		const due = row?.toolUseResult?.scheduledFor;
		if (typeof due === 'number' && Number.isSafeInteger(due)) return due;
	}
	return undefined;
}

interface WakeupRow {
	toolUseResult?: { scheduledFor?: unknown } | null;
	message?: { content?: unknown } | null;
}

function stopsLoop(row: WakeupRow | undefined): boolean {
	const content = row?.message?.content;
	return (
		Array.isArray(content) &&
		content.some((block) => block?.name === 'ScheduleWakeup' && block.input?.stop === true)
	);
}

function parsed(line: string): WakeupRow | undefined {
	try {
		return JSON.parse(line) ?? undefined;
	} catch {
		return undefined;
	}
}
