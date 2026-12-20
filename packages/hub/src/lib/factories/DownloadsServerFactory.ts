import type {
	DownloadHostReceipt,
	DownloadIntent,
	DownloadMethod,
	DownloadRequestInput,
	DownloadResult,
	DownloadsErrorCode,
	DownloadsState,
	VerifiedDownloadApp
} from './DownloadsServerFactory.types';

/** The one public Mac archive. Its name is fixed here; the request URL never builds a storage key. */
export const DOWNLOAD_ARCHIVE = 'Harness-mac-arm64.zip';
export const DOWNLOAD_PATH = `/downloads/${DOWNLOAD_ARCHIVE}`;
/** Only the provisioner's immutable key shape reaches storage; anything else is refused first. */
export const DOWNLOAD_KEY_SHAPE = /^releases\/mac-arm64\/[0-9a-f]{40}\/Harness\.zip$/;
export const PUBLIC_DOWNLOAD_SCOPE = 'public-release-download';

const DENY_RE =
	/deny|denied|forbidden|unauthori[sz]ed|invalid|no[-_ ]?download|no[-_ ]?access|admin[-_ ]?only|private[-_ ]?only|restricted|blocked|suspended|revoked/;

function refuse<T>(
	state: DownloadsState,
	code: DownloadsErrorCode,
	message: string
): DownloadResult<T> {
	return { ok: false, state, code, message };
}

function isAllowedActor(actor: string): boolean {
	const value = actor.trim().toLowerCase();
	return value.length > 0 && !DENY_RE.test(value);
}

function isAllowedScope(scope: string): boolean {
	return scope.trim().toLowerCase() === PUBLIC_DOWNLOAD_SCOPE;
}

function isDownloadMethod(method: string, expected?: DownloadMethod): method is DownloadMethod {
	if (method !== 'GET' && method !== 'HEAD') return false;
	return expected === undefined || method === expected;
}

function hasControlChar(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code < 32 || code === 127) return true;
	}
	return false;
}

function isForbiddenFileName(fileName: string): boolean {
	if (fileName !== fileName.trim() || hasControlChar(fileName)) return true;
	return /[\\/%:?#]|\.\./.test(fileName) || /^[.~$-]/.test(fileName);
}

function isVettedKey(key: string | undefined): key is string {
	return typeof key === 'string' && DOWNLOAD_KEY_SHAPE.test(key);
}

function isVettedTarget(input: DownloadRequestInput): boolean {
	return (
		input.fileName === DOWNLOAD_ARCHIVE && input.pathname === DOWNLOAD_PATH && input.search === ''
	);
}

function matchesReceipt(intent: DownloadIntent, receipt: DownloadHostReceipt): boolean {
	return (
		receipt.trusted === true &&
		receipt.correlationId === intent.correlationId &&
		receipt.asset === intent.asset &&
		receipt.method === intent.method &&
		receipt.key === intent.key
	);
}

/**
 * Pure DownloadsServerFactory decision: checks actor and public release scope, validates the
 * allowlisted Mac archive name and immutable key shape, and emits a scoped typed intent.
 */
export function resolveDownload(input: DownloadRequestInput): DownloadResult<DownloadIntent> {
	if (!isAllowedActor(input.actor) || !isAllowedScope(input.authorizedScope)) {
		return refuse('denied', 'FORBIDDEN', 'Actor or scope is not authorized for download.');
	}
	if (!isDownloadMethod(input.method, input.expectedMethod)) {
		return refuse('denied', 'FORBIDDEN', 'Unsupported download method.');
	}
	if (!input.correlationId.trim()) {
		return refuse('denied', 'MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Correlation id is missing.');
	}
	if (input.fileName && isForbiddenFileName(input.fileName)) {
		return refuse('denied', 'FORBIDDEN', 'Download name must be a bare released file name.');
	}
	if (!isVettedTarget(input) || !isVettedKey(input.releaseKey)) {
		return refuse('not-found', 'NOT_FOUND', 'Requested asset is not a released app.');
	}
	return {
		ok: true,
		state: 'intent-emitted',
		value: {
			kind: 'download-intent',
			method: input.method,
			route: '/downloads/[asset]',
			path: DOWNLOAD_PATH,
			asset: DOWNLOAD_ARCHIVE,
			key: input.releaseKey,
			authorizedScope: PUBLIC_DOWNLOAD_SCOPE,
			correlationId: input.correlationId
		}
	};
}

/**
 * Requires a matching trusted host receipt before returning release metadata; never exposes
 * storage keys, bindings, or secrets on success or refusal.
 */
export function verifyDownloadReceipt(
	intent: DownloadIntent,
	receipt: DownloadHostReceipt | null | undefined
): DownloadResult<VerifiedDownloadApp> {
	if (!receipt || !matchesReceipt(intent, receipt)) {
		return refuse(
			'denied',
			'MISSING_OR_MISMATCHED_HOST_RECEIPT',
			'Trusted host receipt is missing or mismatched.'
		);
	}
	if (!receipt.found) {
		return refuse('not-found', 'NOT_FOUND', 'Requested asset was not found.');
	}
	const size = receipt.size;
	if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0) {
		return refuse(
			'denied',
			'MISSING_OR_MISMATCHED_HOST_RECEIPT',
			'Host receipt reported an invalid asset size.'
		);
	}
	return {
		ok: true,
		state: 'completed',
		value: {
			fileName: intent.asset,
			asset: intent.asset,
			method: intent.method,
			correlationId: intent.correlationId,
			size
		}
	};
}
