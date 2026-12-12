function notFound(): never {
	throw Object.assign(new Error('No matching tracker item'), { code: 'TRACKER_ITEM_NOT_FOUND' });
}

function record(value: unknown) {
	return value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

function identifier(value: unknown): string | undefined {
	const row = record(value);
	const id = row ? (row.item ?? row.id ?? row.key) : value;
	return typeof id === 'string' && id.trim() ? id.trim() : undefined;
}

export async function executeResolveTrackerItem(
	input: Record<string, unknown>,
	deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<unknown> }
): Promise<Record<string, unknown>> {
	const raw = input['validated-request'] ?? input.validatedRequest ?? input.validated_request;
	let validated = record(raw);
	if (typeof raw === 'string') {
		try {
			validated = record(JSON.parse(raw));
		} catch {
			notFound();
		}
	}
	const expected = identifier(validated);
	const item = identifier(input.item) ?? expected;
	if (!item || (expected && expected !== item)) notFound();

	let reply: unknown;
	try {
		reply = await deps.tracker('read', { item });
	} catch {
		notFound();
	}
	if (record(reply)?.ok === false) notFound();
	const content = typeof reply === 'string' ? reply : record(reply)?.content;
	if (typeof content !== 'string' || !content.trim()) notFound();
	// Only the scripted mock reply is a template. Never rewrite a mismatched tracker result.
	const text =
		validated?.mock === true && content.startsWith('{{item}}:')
			? content.replace('{{item}}', item)
			: content.trim();
	if (validated?.mock === true && text.split(':', 1)[0].trim() !== item) notFound();
	return { 'tracker-item': text };
}
