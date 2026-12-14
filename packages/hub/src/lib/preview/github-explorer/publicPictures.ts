import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Reviewed public main captures only. Several components are visible on their host page.
const evidence: Record<string, string> = {
	'hub.page.root': 'hub-screens/screens/after--home--laptop',
	'hub.component.projects-sessions-hub-home': 'hub-screens/screens/after--home--laptop',
	'hub.page.projects': 'full-pass/screens/after--hub-projects--laptop',
	'hub.component.project-list': 'full-pass/screens/after--hub-projects--laptop',
	'hub.component.account-menu': 'full-pass/screens/after--hub-menu--phone',
	'hub.page.public-site-about': 'full-pass/screens/after--hub-about--laptop',
	'hub.page.accounts-access-devices': 'hub-screens/screens/after--devices--laptop',
	'hub.page.projects-project-id-members': 'hub-screens/screens/after--members--laptop',
	'hub.component.members-panel': 'hub-screens/screens/after--members--laptop',
	'hub.page.tracker-overview': 'full-pass/screens/after--hub-tracker-overview--laptop',
	'hub.page.invite-project-id-invitation-id': 'full-pass/screens/after--hub-invite--laptop',
	'hub.page.native-handoff-id': 'full-pass/screens/after--hub-native--laptop',
	'desktop.page.root': 'desktop-home/screens/home--default--laptop',
	'desktop.component.projects-sessions-desktop-home': 'desktop-home/screens/home--default--laptop',
	'desktop.page.settings': 'desktop-screens/screens/after--settings--laptop',
	'desktop.component.project-agent': 'full-pass/screens/after--agent-panel--laptop',
	'desktop.component.catalog-view': 'full-pass/screens/after--catalog-card--laptop',
	'desktop.component.entity-card': 'full-pass/screens/after--catalog-card--laptop',
	'reports.component.select': 'harness-reports/components/select/designs/v001/desktop',
	'reports.component.status-badge': 'harness-reports/components/status-badge/designs/v001/desktop'
};
export function picturePath(kind: string, id: string) {
	if (kind === 'factories') return 'designs/factories/' + id + '/sheet.png';
	return Object.hasOwn(evidence, id) ? 'specification/designs/' + evidence[id] + '.png' : '';
}
function git(...args: string[]) {
	return execFileSync('git', ['--no-replace-objects', ...args], { encoding: 'utf8' }).trim();
}
export function verifiedPng(input: Buffer, root: string) {
	const pointer =
		/^version https:\/\/git-lfs.github.com\/spec\/v1\noid sha256:([0-9a-f]{64})\nsize (\d+)\n?$/.exec(
			input.subarray(0, 200).toString()
		);
	let bytes = input;
	if (pointer) {
		const [, hash, size] = pointer;
		const file = join(root, hash.slice(0, 2), hash.slice(2, 4), hash);
		if (!existsSync(file)) return;
		bytes = readFileSync(file);
		if (bytes.length !== Number(size) || createHash('sha256').update(bytes).digest('hex') !== hash)
			throw Error('Picture hash mismatch');
	}
	if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
		throw Error('Invalid public PNG');
	return bytes;
}
export function publicPictures(commit: string, blobs: Map<string, Buffer>) {
	const root = join(git('rev-parse', '--git-common-dir'), 'lfs/objects');
	const images: Record<string, string> = {};
	function get(kind: string, id: string) {
		const path = picturePath(kind, id);
		const blob = blobs.get(path);
		if (!blob) return null;
		const bytes = verifiedPng(blob, root);
		if (!bytes) return null;
		const key = kind === 'factories' ? id : createHash('sha256').update(bytes).digest('hex');
		images[key] ??= bytes.toString('base64');
		const date = git('log', '-1', '--format=%cs', commit, '--', path);
		if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw Error('Missing date for public picture');
		const device = path.endsWith('--phone.png') ? 'phone' : 'desktop';
		const url = '/api/preview-explorer/harness/images/' + key;
		const caption = 'Recorded ' + date;
		const stateTitle = kind === 'components' ? 'Earlier view in context' : 'Earlier view';
		return {
			preview: { thumbUrl: url, caption },
			gallery: [
				{
					id: key,
					state: 'recorded',
					stateTitle,
					device,
					missing: false,
					url,
					build: commit,
					capturedAt: date,
					caption,
					note: ''
				}
			]
		};
	}
	return { images, get };
}
