// @harness-uid u_kw7hf3onif
/** One approved picture a page design is drawn from. */
export interface ReferencePicture {
	path: string;
	bytes: Buffer;
	sha256: string;
	width: number;
	height: number;
}

/** Each layout is drawn by its own model call, so one long answer never holds both. */
export type ReferenceLayout = 'desktop' | 'phone';
