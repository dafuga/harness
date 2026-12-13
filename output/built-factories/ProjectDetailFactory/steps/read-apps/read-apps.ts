// adapter.projectdetailfactory-read-apps (adapter): Group authorized page and component entities by app without guessing unavailable platforms.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

function isNonEmptyString(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

export async function executeReadApps(
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	if (!isNonEmptyString(input.projectId) || !Array.isArray(input.entities)) {
		throw codedError('non-empty projectId and entities array are required', 'INVALID_INPUT');
	}
	if (input.authorized === false) {
		throw codedError('project is not authorized', 'PROJECT_NOT_FOUND');
	}
	const grouped = new Map<
		string,
		{ id: string; name: string; count: number; platform: string }
	>();
	for (const candidate of input.entities as unknown[]) {
		if (typeof candidate !== 'object' || candidate === null) continue;
		const entity = candidate as Record<string, unknown>;
		if (entity.kind !== 'page' && entity.kind !== 'component') continue;
		const explicitApp = typeof entity.app === 'string' ? entity.app.trim() : '';
		const idPrefix =
			typeof entity.id === 'string' && entity.id.includes('/')
				? entity.id.split('/')[0].trim()
				: '';
		const groupKey = explicitApp || idPrefix || 'default';
		const explicitPlatform =
			typeof entity.platform === 'string' && entity.platform.trim().length > 0
				? entity.platform.trim()
				: '';
		const existing = grouped.get(groupKey);
		if (existing) {
			existing.count += 1;
			if (!existing.platform && explicitPlatform) existing.platform = explicitPlatform;
		} else {
			grouped.set(groupKey, {
				id: groupKey,
				name: groupKey,
				count: 1,
				platform: explicitPlatform
			});
		}
	}
	const apps = Array.from(grouped.values());
	return {
		apps,
		id: apps[0]?.id ?? '',
		name: apps[0]?.name ?? '',
		platform: apps[0]?.platform ?? ''
	};
}
