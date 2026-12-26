// @harness-uid u_pgfk7m3qwd
/**
 * Just enough of a remote for a mocked verified push: it reads back what was pushed. `show-ref`
 * goes to `readRef`, because the commit being pushed is real.
 */
export function fakeGitRemote(readRef: (root: string, args: string[]) => string) {
	let pushed = '';
	return (root: string, args: string[]): string => {
		if (args[0] === 'show-ref') return readRef(root, args);
		if (args[0] === 'remote') return 'fake-remote';
		if (args[0] === 'push') {
			pushed = args.at(-1)!.replace(':', '\t');
			return ' \t' + args.at(-1);
		}
		return args[1] === '--refs' ? pushed : '';
	};
}
