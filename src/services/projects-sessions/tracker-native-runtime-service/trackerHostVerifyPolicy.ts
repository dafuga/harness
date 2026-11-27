// @harness-uid u_bl6xl2h4a3
import type { RouteSet } from './trackerHostVerifyPolicy.types';

/** Runs store their checkout, so aliases must agree on its verification command. */
export const hostVerify = [
	({ repositories, managed }: RouteSet) => {
		const commands = new Map<string, string | undefined>();
		return Object.values(repositories).every(({ repo, platform, verify }) => {
			const agrees = !commands.has(repo) || commands.get(repo) === verify;
			commands.set(repo, verify);
			const backend = platform === 'macos' ? managed?.native : managed?.docker;
			return agrees && (!verify || Boolean(backend));
		});
	},
	'verify needs the route’s managed backend and one command per repository'
] as const;

/** Only macOS workers may run in place: a Docker worker always needs its own worktree. */
export const hostWorktrees = [
	({ repositories }: RouteSet) =>
		Object.values(repositories).every(
			({ platform, worktree }) => worktree !== false || platform === 'macos'
		),
	'worktree: false needs a macOS route'
] as const;

export const noVerify = [
	({ repositories }: RouteSet) => Object.values(repositories).every(({ verify }) => !verify),
	'verify needs the managed Tracker launcher'
] as const;
