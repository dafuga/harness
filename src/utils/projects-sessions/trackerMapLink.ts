// @harness-uid u_s4ssvkbqel
import type { TrackerMapLink } from './trackerMapLink.types';

const issueUrl =
	/^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})\/issues\/([1-9][0-9]{0,9})\/?$/;

/** @pure Read a GitHub issue URL as a map link; anything else gives null. */
export function trackerMapLink(text: string): TrackerMapLink | null {
	const match = issueUrl.exec(text.trim());
	if (!match) return null;
	const [, owner, repo, number] = match;
	if (repo === '.' || repo === '..') return null;
	return {
		owner,
		repo,
		number: Number(number),
		url: `https://github.com/${owner}/${repo}/issues/${number}`
	};
}
