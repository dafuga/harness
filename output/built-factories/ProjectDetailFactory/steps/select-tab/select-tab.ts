// adapter.projectdetailfactory-select-tab (adapter): Handle onApps and onHistory locally, defaulting to Apps and resetting to Apps when project changes.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeSelectTab(
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	if (typeof input.projectId !== 'string' || input.projectId.trim().length === 0) {
		throw codedError('non-empty projectId is required', 'INVALID_INPUT');
	}
	const projectId = input.projectId.trim();
	const previousProjectId =
		typeof input.previousProjectId === 'string' ? input.previousProjectId.trim() : '';
	let selectedTab = 'Apps';
	if (previousProjectId && previousProjectId !== projectId) {
		selectedTab = 'Apps';
	} else if (input.onHistory === true || typeof input.onHistory === 'function') {
		if (typeof input.onHistory === 'function') (input.onHistory as () => void)();
		selectedTab = 'History';
	} else if (input.onApps === true || typeof input.onApps === 'function') {
		if (typeof input.onApps === 'function') (input.onApps as () => void)();
		selectedTab = 'Apps';
	} else {
		selectedTab = input.currentTab === 'History' ? 'History' : 'Apps';
	}
	return { selectedTab };
}
