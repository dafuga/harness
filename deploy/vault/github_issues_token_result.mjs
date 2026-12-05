/* global document */
import { currentGitHubFieldsMatch } from './github_issues_token_dom.mjs';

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
	const scope = { origin, frameId, state };
	tab.listen('Fetch.requestPaused', (event) => {
		handlePause(tab, event, scope).then(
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
		patterns: [{ urlPattern: '*', requestStage: 'Request' }]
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
		return await handleResponse(tab, event, scope);
	}
	const expectedRedirect = state.redirects.get(redirectedRequestId);
	const url = new URL(request.url);
	const initialPost = url.href === origin + resultPath && request.method === 'POST';
	const navigation = event.resourceType === 'Document' && event.frameId === frameId;
	if (!initialPost && !expectedRedirect) {
		if (navigation || !['GET', 'HEAD'].includes(request.method)) {
			await tab.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
			return navigation || url.pathname.startsWith(resultPath) ? null : undefined;
		}
		await tab.send('Fetch.continueRequest', { requestId });
		return;
	}
	if (
		event.frameId !== frameId ||
		(initialPost && (state.requests.size > 0 || !submissionMatches(request))) ||
		(expectedRedirect && (url.href !== expectedRedirect || request.method !== 'GET'))
	) {
		await tab.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
		return null;
	}
	state.requests.add(requestId);
	await tab.send('Fetch.continueRequest', { requestId, interceptResponse: true });
}

function submissionMatches(request) {
	const contentType = Object.entries(request.headers).find(
		([name]) => name.toLowerCase() === 'content-type'
	)?.[1];
	return (
		contentType?.split(';')[0].trim().toLowerCase() === 'application/x-www-form-urlencoded' &&
		typeof request.postData === 'string' &&
		request.postData.length < 32_768 &&
		currentGitHubFieldsMatch(new URLSearchParams(request.postData))
	);
}

async function handleResponse(tab, event, scope) {
	const { state, origin } = scope;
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
	let body;
	try {
		if (
			state.requests.has(requestId) &&
			responseStatusCode === 200 &&
			header('content-type')?.split(';')[0].trim().toLowerCase() === 'text/html'
		) {
			body = await tab.send('Fetch.getResponseBody', { requestId });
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
	return body ? await findCredential(tab, body) : null;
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

async function findCredential(tab, { body, base64Encoded }) {
	if (body.length > bodyLimit) return null;
	const content = base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body;
	const parser = await tab.openBlankTab();
	let credential;
	let failure;
	try {
		const { result } = await parser.send('Runtime.evaluate', {
			expression: `(${readIssuanceField})(${JSON.stringify(content)})`,
			returnByValue: true
		});
		credential = result?.value;
	} catch (error) {
		failure = { error };
	}
	// A parser tab that fails to close outranks the evaluation's own failure.
	if (!(await parser.close())) throw new Error();
	if (failure) throw failure.error;
	return credential ?? null;
}

// An unattached template keeps provider scripts, markup and resources inert.
function readIssuanceField(html) {
	if (document.URL !== 'about:blank') return null;
	const template = document.createElement('template');
	template.innerHTML = html;
	const matches = new Set();
	for (const field of template.content.querySelectorAll(
		'#new-oauth-token,.new-token-value,.new-token-value clipboard-copy[value]'
	)) {
		for (const value of [field.getAttribute('value'), field.textContent.trim()]) {
			if (/^github_pat_[A-Za-z0-9_]{40,117}$/.test(value)) matches.add(value);
		}
	}
	return matches.size === 1 ? matches.values().next().value : null;
}
