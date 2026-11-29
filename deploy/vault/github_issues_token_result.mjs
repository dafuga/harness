const resultPath = '/settings/personal-access-tokens';
const bodyLimit = 4 * 1024 * 1024;
const redirectStatus = new Set([301, 302, 303]);
const maskedReceipt = Buffer.from('<!doctype html><title>Private Vault response</title>').toString(
	'base64'
);

// Arm before clicking the checked form. The provider's response is never released to the renderer.
export async function armGitHubResult(tab, origin, consume) {
	const { frameTree } = await tab.send('Page.getFrameTree', {});
	const frameId = frameTree.frame.id;
	const receipt = Promise.withResolvers();
	const state = { requests: new Set(), redirects: new Map() };
	tab.listen('Fetch.requestPaused', (event) => {
		handlePause(tab, event, { origin, frameId, state }).then(
			(result) => {
				if (result !== undefined) receipt.resolve(result);
			},
			() => receipt.resolve(null)
		);
	});
	await tab.send('Network.enable', {});
	await tab.send('Network.setCacheDisabled', { cacheDisabled: true });
	await tab.send('Network.setBypassServiceWorker', { bypass: true });
	await tab.send('Fetch.enable', {
		patterns: ['Document', 'XHR', 'Fetch'].map((resourceType) => ({ resourceType }))
	});
	return async () => {
		const timed = Promise.withResolvers();
		const timer = setTimeout(() => timed.resolve(null), 35_000);
		try {
			const credential = await Promise.race([receipt.promise, timed.promise]);
			return credential ? await consume(credential) : null;
		} finally {
			clearTimeout(timer);
		}
	};
}

async function handlePause(tab, event, scope) {
	const { origin, frameId, state } = scope;
	const { requestId, request, redirectedRequestId, responseStatusCode, responseErrorReason } =
		event;
	if (responseStatusCode !== undefined || responseErrorReason) {
		return await handleResponse(tab, event, state, origin);
	}
	const expectedRedirect = state.redirects.get(redirectedRequestId);
	const url = new URL(request.url);
	const initialPost = url.href === origin + resultPath && request.method === 'POST';
	if (!initialPost && !expectedRedirect) {
		await tab.send('Fetch.continueRequest', { requestId });
		return;
	}
	if (
		event.frameId !== frameId ||
		(initialPost && state.requests.size > 0) ||
		(expectedRedirect && (url.href !== expectedRedirect || request.method !== 'GET'))
	) {
		await tab.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
		return null;
	}
	state.requests.add(requestId);
	await tab.send('Fetch.continueRequest', { requestId, interceptResponse: true });
}

async function handleResponse(tab, event, state, origin) {
	const { requestId, request, responseStatusCode, responseHeaders = [] } = event;
	const header = (name) =>
		responseHeaders.find((entry) => entry.name.toLowerCase() === name)?.value;
	if (state.requests.has(requestId) && redirectStatus.has(responseStatusCode)) {
		const location = approvedRedirect(header('location'), request.url, origin);
		if (location && state.redirects.size < 3) {
			state.redirects.set(requestId, location);
			await tab.send('Fetch.continueRequest', { requestId });
			return;
		}
	}
	let credential = null;
	try {
		if (state.requests.has(requestId) && responseStatusCode === 200) {
			const body = await tab.send('Fetch.getResponseBody', { requestId });
			credential = findCredential(body);
		}
	} finally {
		await tab.send('Fetch.fulfillRequest', {
			requestId,
			responseCode: 200,
			responseHeaders: [
				{ name: 'Content-Type', value: 'text/html; charset=utf-8' },
				{ name: 'Content-Security-Policy', value: "default-src 'none'" },
				{ name: 'Cache-Control', value: 'no-store' }
			],
			body: maskedReceipt
		});
	}
	return credential;
}

function approvedRedirect(location, base, origin) {
	if (!location) return null;
	try {
		const url = new URL(location, base);
		const path = new RegExp('^' + resultPath + '(?:/[0-9]+)?/?$');
		if (
			url.origin === origin &&
			!url.username &&
			!url.password &&
			!url.hash &&
			(!url.search || url.search === '?type=beta') &&
			path.test(url.pathname)
		)
			return url.href;
	} catch {
		return null;
	}
	return null;
}

function findCredential({ body, base64Encoded }) {
	if (body.length > bodyLimit) return null;
	const content = base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body;
	const matches = new Set(
		content.match(/(?<![A-Za-z0-9_])github_pat_[A-Za-z0-9_]{40,117}(?![A-Za-z0-9_])/g)
	);
	return matches.size === 1 ? matches.values().next().value : null;
}
