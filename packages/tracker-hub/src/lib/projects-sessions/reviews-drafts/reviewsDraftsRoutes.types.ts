export type OwnerDraftAction =
	| { action: 'edit'; id: string; revision: number; message: unknown }
	| { action: 'discard'; id: string; revision: number }
	| { action: 'send'; id: string; revision: number; expectedSha256?: string };
