export type DownloadMethod = 'GET' | 'HEAD';

export interface DownloadRequestInput {
	fileName: string | undefined;
	pathname: string;
	search: string;
	method: string;
	expectedMethod?: DownloadMethod;
	releaseKey: string | undefined;
}

export interface ReleasedFile {
	method: DownloadMethod;
	key: string;
}

/** What storage answers: the object's own name and size, with a body on GET. */
export interface StoredFile {
	key?: string;
	size: number;
	body?: unknown;
}
