import type { SessionReadOutcome } from '../v13LinkedSession';

export async function readProjects(
	path: string
): Promise<SessionReadOutcome<Record<string, unknown>>> {
	const suffix =
		path === '/preview/projects' ? 'projects' : path.slice('/preview/projects/'.length);
	const failed = (message: string) => ({
		status: 'error' as const,
		value: null,
		staleNotice: null,
		error: { state: 'no-answer' as const, retryable: true, message }
	});
	if (
		!path.startsWith('/preview/projects') ||
		!/^([\w.-]+\/)*[\w.-]+$/.test(suffix) ||
		suffix.split('/').some((p) => p === '.' || p === '..')
	)
		return failed('Project not found.');
	try {
		const response = await fetch('/api/preview-explorer/' + suffix, {
			cache: 'no-store',
			credentials: 'same-origin',
			redirect: 'error'
		});
		if (response.ok)
			return {
				status: 'ready',
				value: await response.json(),
				answered: 0,
				linked: 0,
				error: null,
				staleNotice: null
			};
		if (response.status === 401) return failed('Sign in to see projects.');
		if (response.status === 403) return failed('Link a computer to your account to see projects.');
		if (response.status === 503) return failed('Could not check the linked computer. Try again.');
		if (response.status === 404) return failed('Project or part not found.');
	} catch {}
	return failed('Could not load the project. Try again.');
}
