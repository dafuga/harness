// @harness-uid u_kw7hf3onif
/* Red-phase stub: right signatures, does nothing; replaced by the fix commit. */
export function createFakePrRunner(_url: string, _options: { fail?: 'git' | 'gh' } = {}) {
	return {
		kind: 'fake' as const,
		calls: [] as Array<{ command: string; args: string[] }>,
		run: async () => ''
	};
}

export async function openFactoryPr(input: {
	root: string;
	files: string[];
	branch: string;
	title: string;
	body: string;
	mock?: boolean;
}) {
	return {
		opened: false,
		branch: input.branch,
		title: input.title,
		body: input.body,
		files: [] as string[]
	};
}
