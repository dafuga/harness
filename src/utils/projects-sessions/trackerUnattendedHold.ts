// @harness-uid u_44hv53nfiu
/** Work the launcher never starts by itself. The launcher and Hub Home share these rules. */
const nonWorkAgent =
	/^(?:(?:cos|chief[-_ ]of[-_ ]staff|personal|brainstorm(?:ing)?)(?:$|[-_ ])|(?:daniel|dad|coach|life[-_ ]?coach|claire|boating|doc|email-router|recruiting)$)/i;
const nonWorkTitle = /^\s*(?:decision|brainstorm(?:ing)?)(?::|\s+for\b)/i;
const reminderTitle = /^\s*(?:remind(?:er)?\b|watch:)/i;
const deployTitle = /\bPROD\s+DEPLOY/i;

export const trackerPlanLaunchHold =
	'item is a plan; only tasks can launch. Change it to a task before requesting launch.';

/** Personal and family agents, including the Chief of Staff's own list. */
export function trackerNonWorkAgent(agent: string | null | undefined): boolean {
	return nonWorkAgent.test((agent ?? '').trim());
}

/**
 * Two lists say what is personal, and they differ on purpose.
 *
 * Names whose items are never a "Needs you" on Daniel's own devices: the Mac inbox, the iPhone and
 * push. It stays short, because a question from any other agent must still reach Daniel there.
 */
const personalNames = ['personal', 'dad', 'family'];
/**
 * Names whose items never leave the Mac for the linked Hub, and which Reminders lists as personal.
 * It is wider: a question can be Daniel's to answer and still be too private for a Hub page.
 */
const privateNames = new Set([
	...personalNames,
	'doc',
	'claire',
	'boating',
	'coach',
	'lifecoach',
	'recruiting'
]);

/**
 * Daniel's own and family items. They show only under Reminders, never in Needs you or project
 * status. Give an item one of these agents to make it personal.
 */
export function trackerPersonalAgent(agent: string | null | undefined): boolean {
	const name = (agent ?? '').trim().toLowerCase();
	return personalNames.includes(name) || /^personal[-_ ]/.test(name);
}

/** An agent or project whose work no linked Hub page may show, name or count. */
export function trackerPrivateName(name: string | null | undefined): boolean {
	const plain = (name ?? '').toLowerCase().replace(/[-_\s]+/g, '');
	return privateNames.has(plain) || trackerPersonalAgent(name?.replace(/\s+/g, ' '));
}

export function trackerReminderTitle(title: string): boolean {
	return reminderTitle.test(title);
}

export function trackerUnattendedHold({
	title,
	owner,
	agent
}: {
	title: string;
	owner?: string | null;
	agent?: string | null;
}): string | null {
	if (deployTitle.test(title)) return 'production deploy requires an explicit launch';
	if (
		reminderTitle.test(title) ||
		nonWorkTitle.test(title) ||
		/^daniel(?: fugere)?$/i.test((owner ?? '').trim())
	) {
		return 'decision or reminder for Daniel';
	}
	return trackerNonWorkAgent(agent) ? 'personal, brainstorming or Chief of Staff agent' : null;
}
