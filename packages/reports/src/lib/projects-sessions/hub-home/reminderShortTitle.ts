// @harness-uid u_kdv5zirkiv
const lead = /^(?:reminder\s*:\s*|remind me to\s+|remember to\s+)/i;
const command = /^(?:(?:python3?|bash|sh|zsh|node|bun|bunx|npx|deno|ruby)\s|\.{0,2}\/|~\/)/;
const script = /(?:^|[\s/])([\w.-]+?)\.(?:py|sh|ts|js|mjs|rb)(?=\s|$)/;
const link = /https?:\/\/([^\s/]+)\S*/g;
const breaks = ['. ', ' - ', ' (', ';', '\n'];
const longest = 60;
const shortest = 8;

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "python3 -I ~/bin/msig-approvals.py --all" reads "Run msig approvals". */
function commandTitle(text: string): string | null {
	if (!command.test(text)) return null;
	const named = script.exec(text)?.[1] ?? /^\S*\/([\w.-]+)(?=\s|$)/.exec(text)?.[1];
	const words = named?.replace(/[-_.]+/g, ' ').trim();
	return words ? `Run ${words}` : null;
}

/** The first sentence or clause, cut at a word when it is still too long for one line. */
function clip(text: string): string {
	const cuts = breaks.map((mark) => text.indexOf(mark)).filter((at) => at >= shortest);
	const head = cuts.length ? text.slice(0, Math.min(...cuts)) : text;
	if (head.length <= longest) return head;
	const space = head.lastIndexOf(' ', longest);
	return `${head.slice(0, space > shortest ? space : longest).replace(/[\s,:]+$/, '')}…`;
}

/**
 * @pure A reminder's one-line title for a list row. The full text stays in the detail view:
 * a command becomes "Run <script name>", a web address becomes its host, and a long instruction
 * is cut at its first sentence.
 */
export function reminderShortTitle(title: string): string {
	const text = title.trim().replace(lead, '').trim();
	const run = commandTitle(text);
	if (run) return run;
	const short = clip(text.replace(link, '$1')).trim();
	// A command without a script name keeps its own spelling.
	return (command.test(text) ? short : sentence(short)) || title.trim();
}
