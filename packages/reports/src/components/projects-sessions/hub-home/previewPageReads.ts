import { readPlatforms } from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
import type { AppViewerFetcher } from '$reports/lib/projects-sessions/hub-home/appViewerAdapter.types';
import { buildPlatformOption } from './previewPlatform';
import type { PreviewPlatformOption } from './previewHeader.types';

/** Read project platforms through the page engine transport; returns [] when unavailable. */
export async function loadPreviewPlatforms(
	projectId: string,
	fetcher?: AppViewerFetcher
): Promise<readonly PreviewPlatformOption[]> {
	if (!fetcher || !projectId.trim()) return [];
	try {
		const res = await readPlatforms(projectId, fetcher);
		return res.platforms.map((platform) => buildPlatformOption(platform));
	} catch {
		return [];
	}
}
