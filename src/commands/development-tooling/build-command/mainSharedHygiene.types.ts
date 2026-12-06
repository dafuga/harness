// @harness-uid u_kw7hf3onif
export type MainSharedCleanup = {
	removeFiles: string[];
	renameFiles: { from: string; to: string }[];
};

export type SharedRef = {
	name: string;
	ids: string[];
	usedBy?: string[];
};

export type KeptMain = {
	name: string;
	held: Set<string>;
};

export type OwnerRep = {
	forMatch: string;
	matchName: string;
	fallback: string;
};
