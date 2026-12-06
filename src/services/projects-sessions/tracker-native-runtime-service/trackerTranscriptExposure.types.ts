// @harness-uid u_bl6xl2h4a3
export interface TrackerTranscriptExposure {
	type: string;
	byte: number;
	session: string;
	identity: string;
	itemId?: string;
	/** Absent where a match cannot identify its value. */
	digest?: string;
}

export interface TrackerTranscriptFile {
	path: string;
	session: string;
	dev: number;
	ino: number;
}

export interface TrackerTranscriptRotation {
	rotationId: string;
	type: string;
	session: string;
	note: string;
	reopen: boolean;
}
