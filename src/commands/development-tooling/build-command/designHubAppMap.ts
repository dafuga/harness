// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import type { HubNavSelection } from './designHubAppMap.types';

export type { HubNavSelection };

const settings: HubNavSelection = { sidebar: 'settings', phoneTab: 'more' };
const home: HubNavSelection = { sidebar: 'home', phoneTab: 'home' };
const tasks: HubNavSelection = { sidebar: 'tasks', phoneTab: 'tasks' };
const reminders: HubNavSelection = { sidebar: 'reminders', phoneTab: 'reminders' };
const agents: HubNavSelection = { sidebar: 'agents', phoneTab: 'agents' };
const projects: HubNavSelection = { sidebar: 'projects', phoneTab: 'more' };
const scheduled: HubNavSelection = { sidebar: 'scheduled', phoneTab: 'more' };
const plans: HubNavSelection = { sidebar: 'plans', phoneTab: 'more' };

/** Canonical Hub app map placing every known Hub page under its parent sidebar link and phone tab. */
export const hubAppPageNav: Record<string, HubNavSelection> = {
	hubhomepage: home,
	hubhomeprojectspage: home,
	hubneedsyoupage: home,
	hubblockerspage: home,
	hubexplorerpage: home,
	huboverviewpage: home,
	hubtaskspage: tasks,
	hubtaskdetailpage: tasks,
	hubtrackeroverviewpage: tasks,
	trackerinboxpage: tasks,
	trackerworkpage: tasks,
	hubreminderspage: reminders,
	trackerreminderspage: reminders,
	hubagentspage: agents,
	hubxfeedpage: agents,
	privatebrowserspage: agents,
	privatebrowserviewerpage: agents,
	threadpage: agents,
	hubprojectspage: projects,
	hubmemberspage: projects,
	hubdesignspage: projects,
	hubjoinprojectpage: projects,
	projectoverviewpage: projects,
	projectgatepage: projects,
	entitypage: projects,
	catalogpage: projects,
	hublistspage: projects,
	hublistdetailpage: projects,
	hublistfieldspage: projects,
	hublisthistorypage: projects,
	hublistrefreshpage: projects,
	hublistrowdetailpage: projects,
	hublivelistpage: projects,
	hubscheduledpage: scheduled,
	hubplanspage: plans,
	hubplandetailpage: plans,
	hubsettingspage: settings,
	hubsettingshomepage: settings,
	vaultsettingspage: settings,
	vaultrequestspage: settings,
	vaultentriespage: settings,
	hubconnectdevicepage: settings,
	connectdevicepage: settings,
	newdevicecodepage: settings,
	phonepairingpage: settings,
	hubaboutpage: settings
};

const navPatterns: [RegExp, HubNavSelection][] = [
	[/Settings|ConnectDevice|DeviceTrust|DeviceCode|Vault|About/i, settings],
	[/Reminders?/i, reminders],
	[/Tasks?|TaskDetail|Tracker(?:Overview|Inbox|Work)/i, tasks],
	[/Agents?|PrivateBrowser|Thread|Xfeed/i, agents],
	[
		/Projects?|Members|Designs|Lists?|LiveList|ListDetail|ListFields|ListHistory|ListRefresh|ListRowDetail/i,
		projects
	],
	[/Scheduled/i, scheduled],
	[/Plans?|PlanDetail/i, plans],
	[/Home|NeedsYou|Blockers|Explorer|Overview/i, home]
];

const cleanTarget = (target: string) => target.replace(/^the page\s+/i, '').trim();
const pageKey = (target: string) =>
	cleanTarget(target)
		.replace(/[^a-z0-9]/gi, '')
		.toLowerCase();

/** Whether `target` is explicitly listed in the canonical Hub app page map. */
export function isMappedHubAppPage(target: string): boolean {
	return Boolean(hubAppPageNav[pageKey(target)]);
}

/** Expected active sidebar link and phone tab from the Hub app map; empty when unmapped. */
export function expectedShellSelection(target: string): Partial<HubNavSelection> {
	const mapped = hubAppPageNav[pageKey(target)];
	if (mapped) return mapped;
	const clean = cleanTarget(target);
	for (const [pattern, selection] of navPatterns) {
		if (pattern.test(clean)) return selection;
	}
	return {};
}

/** Require a known Hub app-map placement for a Hub shell page; never default to Home. */
export function requireShellSelection(target: string): HubNavSelection {
	const selected = expectedShellSelection(target);
	if (selected.sidebar && selected.phoneTab) {
		return { sidebar: selected.sidebar, phoneTab: selected.phoneTab };
	}
	throw new ExpectedCliError(
		`"${cleanTarget(target)}" has no place in the Hub app map (designHubAppMap.ts); map its parent nav section instead of defaulting to Home.`
	);
}
