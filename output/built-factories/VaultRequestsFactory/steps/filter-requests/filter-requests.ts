// adapter.vaultrequestsfactory-filter-requests (adapter): Handle onPending and onHistory locally, starting on Pending and preserving tab on refresh.

function codedError(message: string, code: 'INVALID_INPUT' | 'UNAUTHORIZED' | 'NATIVE_VAULT_UNAVAILABLE'): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeFilterRequests(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (!Array.isArray(input.requests)) {
		throw codedError('requests must be an array', 'INVALID_INPUT');
	}

	let selectedTab: 'Pending' | 'History';
	if (input.onHistory === true || typeof input.onHistory === 'function') {
		if (typeof input.onHistory === 'function') {
			await (input.onHistory as () => unknown)();
		}
		selectedTab = 'History';
	} else if (input.onPending === true || typeof input.onPending === 'function') {
		if (typeof input.onPending === 'function') {
			await (input.onPending as () => unknown)();
		}
		selectedTab = 'Pending';
	} else {
		selectedTab = input.currentTab === 'History' ? 'History' : 'Pending';
	}

	const filteredRequests = input.requests.filter((item) => {
		if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
		const status = (item as Record<string, unknown>).status;
		if (selectedTab === 'Pending') {
			return status === 'Pending on iPhone';
		}
		return status === 'Approved' || status === 'Denied';
	});

	return {
		selectedTab,
		filteredRequests
	};
}
