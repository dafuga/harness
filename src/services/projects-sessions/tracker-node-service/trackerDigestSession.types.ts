// @harness-uid u_gvqtr5mdwv

export type DigestSessionItem = {
	event?: string;
	item_id?: string;
	id?: string;
	title?: string | null;
	question?: string | null;
	reason?: string | null;
	needs_daniel?: boolean;
	waited_on?: boolean;
	first_noticed_at?: string;
	at?: string;
};

export type DigestSessionPayload = {
	text?: string;
	suggestion?: string;
	event?: string;
	items?: DigestSessionItem[];
};
