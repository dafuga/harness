import { expect, test } from 'vitest';
import { serveExploreParts } from '../src/lib/factories/PartsServerFactory.explore';
import type { LiveProjectPartsSnapshot } from '../src/lib/explorer/readLiveProjectParts.types';
import { explorerParts } from '../../reports/src/lib/projects-sessions/hub-home/ProjectsFactory';

test('published reviews keep a verified tablet image and reject mismatched paths', async () => {
	const payload = (await serveExploreParts().json()) as LiveProjectPartsSnapshot;
	const page = payload.pages.find((part) => part.name === 'HubTasksDuetPage')!;
	const path = '/api/explore/screenshot/tasks-tablet.png';
	page.screenshots = { ...page.screenshots, tablet: path };
	const image = { ...page.captures![0], viewport: 'tablet', path };
	page.captures!.push(image, { ...image, path: '/api/explore/screenshot/tasks-phone.png' });
	const review = explorerParts(payload).find((part) => part.id === page.name)?.published;
	expect(review?.images.filter((i) => i.viewport === 'tablet')).toEqual([image]);
});
