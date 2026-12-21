// @harness-uid u_r7qgepnoax
import { nativeTrackerAdapterUsage } from './nativeTrackerAdapterRequest';
import { nativeTrackerJobHelp } from './nativeTrackerJobRequest';
import { nativeTrackerCommands } from './nativeTrackerRequest';

export function wantsNativeTrackerHelp(args: string[]): boolean {
	if (args[0] === 'host-work' && args.length > 2) return false;
	return (args[0] ?? 'help') === 'help' || args.includes('--help') || args.includes('-h');
}

export function printNativeTrackerHelp(): number {
	console.log(
		`Usage: tracker <command> [arguments] [--json]\nNative commands: ${nativeTrackerCommands}\n` +
			'Drafts: draft create <json-file> | draft list | draft show <id> | draft discard <id>\n' +
			'Local: claim <item> [--release | --replace] <path...>, land <item> <PR> [--skip-tests] [--accept-tolerances] [--by <who>] [--full], instructions [--check] [file...]\n' +
			'Release replay: replay freeze <item> <SHA> | replay thaw <item> <SHA> <ticket>\n' +
			'Launch: launch <id> [--force] [--context-limit <tokens|default>] [--no-repo | --sparse <path>... | --checkout <full|none>], unlaunch <id> [--never], launch on <id>\n' +
			'Context: update <id> --context-limit <tokens|default> (default 150000, maximum 200000)\n' +
			'Run work on another computer: host-work <ssh|colima> <computer> -- <command> [args...]\n' +
			'Subcommands: autolaunch [status|dry-run|pause|resume|clear-quota <codex|claude|gemini|antigravity-claude-gpt>|' +
			'prefer claude|gemini --until <ISO>|prefer default|pause codex|claude --until <ISO>|resume codex|claude], ' +
			`${nativeTrackerAdapterUsage}, ` +
			'backup now|list|verify <file>|restore <file> --to <new path> [--without-local-state], ' +
			'web-push setup --origin https://<hub> [--rotate]|status\n' +
			'Watchdog: watchdog alerts | ack <receipt> | dry-run [--item ID]\n' +
			'Peer coordination: alert <id> "<message>" --peer\n' +
			'Host commands: health [--alert|--recover], supervise, service print|install|uninstall\n' +
			'Ask review: flag queues a draft with Chief of Staff. Waiting-on-Daniel blocks and alerts go there too.\n' +
			'Chief of Staff: review [id] --by "Chief of Staff", answer <id> "<answer>" --by "Chief of Staff",\n' +
			'  or release <id> "<question>" --option "<label>=<effect>" --option "<label>=<effect>" --recommend N --by "Chief of Staff".\n' +
			nativeTrackerJobHelp
	);
	return 0;
}
