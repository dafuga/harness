export type DownloadsErrorCode = 'NOT_FOUND' | 'FORBIDDEN' | 'MISSING_OR_MISMATCHED_HOST_RECEIPT';

export type DownloadsState =
	| 'waiting'
	| 'checking-scope'
	| 'resolving-asset'
	| 'intent-emitted'
	| 'completed'
	| 'not-found'
	| 'denied';

export type DownloadMethod = 'GET' | 'HEAD';

export interface DownloadRequestInput {
	actor: string;
	authorizedScope: string;
	fileName: string | undefined;
	pathname: string;
	search: string;
	method: string;
	expectedMethod?: DownloadMethod;
	correlationId: string;
	releaseKey: string | undefined;
}

export interface DownloadIntent {
	kind: 'download-intent';
	method: DownloadMethod;
	route: '/downloads/[asset]';
	path: string;
	asset: string;
	key: string;
	authorizedScope: string;
	correlationId: string;
}

export interface DownloadHostReceipt {
	trusted: boolean;
	correlationId: string;
	asset: string;
	method: DownloadMethod;
	key: string;
	found: boolean;
	size?: number;
}

export interface VerifiedDownloadApp {
	fileName: string;
	asset: string;
	method: DownloadMethod;
	correlationId: string;
	size: number;
}

export type DownloadResult<T> =
	| { ok: true; state: DownloadsState; value: T }
	| { ok: false; state: DownloadsState; code: DownloadsErrorCode; message: string };
