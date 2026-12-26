import type { Platform } from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
import type {
	PlatformFrameKind,
	PreviewPlatformConsoleData,
	PreviewPlatformOption,
	PreviewPlatformPlacement,
	PreviewPlatformScreenSize
} from './previewHeader.types';

export const PREVIEW_SCREEN_SIZES: readonly {
	readonly id: PreviewPlatformScreenSize;
	readonly label: string;
	readonly hint: string;
}[] = [
	{ id: 'auto', label: 'This screen', hint: '' },
	{ id: 'phone', label: 'Mobile', hint: '390 wide' },
	{ id: 'tablet', label: 'Tablet', hint: '820 wide' },
	{ id: 'desktop', label: 'Desktop', hint: '1440 wide' }
];

const UI_PLATFORMS = new Set(['ios', 'android', 'macos', 'web']);

export function isUiPlatform(platformId?: string | null): boolean {
	return Boolean(platformId && UI_PLATFORMS.has(platformId));
}

export function platformFrameKind(platformId?: string | null): PlatformFrameKind {
	if (!platformId) return 'none';
	if (platformId === 'ios' || platformId === 'android') return 'phone';
	if (platformId === 'macos') return 'macos';
	if (platformId === 'web') return 'web';
	return 'console';
}

export function screenSizeForWidth(width?: number | null): 'phone' | 'tablet' | 'desktop' {
	if (typeof width !== 'number' || !Number.isFinite(width) || width <= 0) return 'desktop';
	if (width <= 640) return 'phone';
	if (width <= 1024) return 'tablet';
	return 'desktop';
}

export function platformEffectiveScreenSize(
	size: PreviewPlatformScreenSize,
	platformId?: string | null
): PreviewPlatformScreenSize {
	if (platformId === 'ios' || platformId === 'android') return 'phone';
	if (platformId === 'macos') return size === 'tablet' || size === 'desktop' ? size : 'desktop';
	return size;
}

export function platformUrlSlug(title?: string | null): string {
	return (title ?? '')
		.trim()
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/[^a-zA-Z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.toLowerCase();
}

export function platformConsoleTitle(platform: { id: string; name: string }): string {
	if (platform.id === 'cli') return 'zsh · tracker';
	if (platform.id === 'worker') return 'Cloudflare Worker · logs';
	return `${platform.name} · logs`;
}

export function buildPlatformOption(
	platform: Platform,
	builtPercent?: number | null
): PreviewPlatformOption {
	const disabled = platform.status.trim().toLowerCase() === 'not set up';
	return {
		id: platform.id,
		name: platform.name,
		status: platform.status,
		version: platform.version,
		build: platform.build,
		hasUi: isUiPlatform(platform.id),
		builtPercent: builtPercent ?? null,
		disabled
	};
}

export function formatPartLabelText(
	name: string,
	factory?: string,
	count = 1,
	off = false
): string {
	const suffix = factory ? ` · ${factory}` : '';
	const qty = count > 1 ? ` ×${count}` : '';
	const note = off ? ' · not here' : '';
	return `${name}${suffix}${qty}${note}`;
}

export function platformMissingNote(
	partId: string,
	platform: { id: string; name: string },
	placements?: readonly PreviewPlatformPlacement[]
): string | null {
	const row = placements?.find((item) => item.id === partId);
	if (!row) return null;
	if (row.runsOn.includes(platform.id)) return row.unavailableReason ?? null;
	return row.unavailableReason ?? `Does not run on ${platform.name}`;
}

export function computePlatformConsoleData(
	platform: { id: string; name: string },
	placements: readonly PreviewPlatformPlacement[],
	endpoints: readonly string[] = [],
	pageName?: string
): PreviewPlatformConsoleData {
	const running = placements.filter((item) => item.runsOn.includes(platform.id));
	const notHere = placements.filter((item) => !item.runsOn.includes(platform.id));
	const command =
		platform.id === 'cli' && pageName ? `$ harness parts ${pageName} --on cli` : undefined;
	return { command, running, endpoints, notHere };
}
