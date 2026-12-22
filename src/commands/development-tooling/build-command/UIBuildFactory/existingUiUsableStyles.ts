import { applyStyles } from '../existingUiStyles';

/** Models sometimes name a rule that is missing or repeated. Keep the edits that do apply. */
export function applyUsableStyles(files: Map<string, string>, edits: readonly unknown[]) {
	let current = new Map(files);
	const skipped: string[] = [];
	for (const change of edits) {
		try {
			current = new Map([...current, ...applyStyles(current, [change])]);
		} catch (error) {
			skipped.push(error instanceof Error ? error.message.slice(0, 200) : 'Unusable edit');
		}
	}
	const changes = [...current].filter(([file, text]) => files.get(file) !== text);
	return { changes, skipped };
}
