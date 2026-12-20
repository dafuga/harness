import type {
	CompareKey,
	PrototypePlanGroup,
	VersionPickerPrototypeOption,
	VersionPickerTab,
	VersionPickerTone
} from './VersionPicker.types';

export type { PrototypePlanGroup };

export const VERSION_PICKER_TABS: readonly {
	readonly id: VersionPickerTab;
	readonly label: string;
}[] = [
	{ id: 'env', label: 'Environments' },
	{ id: 'build', label: 'Builds' },
	{ id: 'proto', label: 'Prototype' }
];

export function defaultPickerTab(key: CompareKey): VersionPickerTab {
	if (key.startsWith('b:')) return 'build';
	if (key.startsWith('p:')) return 'proto';
	return 'env';
}

export function groupPrototypeVersions(
	items: readonly VersionPickerPrototypeOption[]
): PrototypePlanGroup[] {
	const groups = new Map<
		string,
		{ planId: string; planTitle: string; versions: VersionPickerPrototypeOption[] }
	>();
	for (const item of items) {
		const existing = groups.get(item.planId);
		if (existing) {
			existing.versions.push(item);
		} else {
			groups.set(item.planId, {
				planId: item.planId,
				planTitle: item.planTitle,
				versions: [item]
			});
		}
	}
	return [...groups.values()];
}

export function mapToneToDot(tone?: VersionPickerTone): 'ok' | 'warn' | 'info' | undefined {
	if (tone === 'ok') return 'ok';
	if (tone === 'warn' || tone === 'bad') return 'warn';
	return undefined;
}

export function emptyPickerMessage(tab: VersionPickerTab, projectName = 'This project'): string {
	const safeName = projectName.trim() || 'This project';
	if (tab === 'env') return `${safeName} has no running app yet.`;
	if (tab === 'build') return `${safeName} has no builds yet.`;
	return `${safeName} has no prototype yet.`;
}

export function formatBuildTitle(version: string, builtAt: string): string {
	return builtAt.trim() ? `${version}, ${builtAt}` : version;
}

export function formatBuildSubtitle(
	commit: string,
	note: string,
	unavailableReason?: string
): string {
	if (unavailableReason?.trim()) return unavailableReason.trim();
	const parts = [commit.trim(), note.trim()].filter(Boolean);
	return parts.join(' · ');
}

export function formatPrototypeTitle(version: string, latest: boolean): string {
	return latest ? `Version ${version}, latest` : `Version ${version}`;
}

export function formatNearestBuildLabel(nearestKey: CompareKey): string {
	if (nearestKey.startsWith('b:')) return `Compare with ${nearestKey.slice(2)}`;
	if (nearestKey.startsWith('e:')) return `Compare with ${nearestKey.slice(2)}`;
	return 'Compare with nearest version';
}
