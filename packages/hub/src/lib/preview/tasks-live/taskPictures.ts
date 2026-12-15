import type { HomeTaskCard } from '$reports/lib/projects-sessions/hub-home/homeTaskCards.types';

export interface PictureReader {
	clearTaskPictures?(): void;
	readTaskPicture?(card: HomeTaskCard, key: string): Promise<unknown>;
}

/** Bind the displayed task to its original parsed card. Never search another Mac by id. */
export function taskPictures(card: HomeTaskCard, client: PictureReader, current: () => boolean) {
	const ids = card.pictureIds;
	if (card.held || !ids?.length || new Set(ids).size !== ids.length) return {};
	return {
		pictures: {
			count: ids.length,
			async read(index: number): Promise<string | null> {
				const key = ids[index];
				if (!Number.isInteger(index) || !key || !current()) return null;
				try {
					const doc = (await client.readTaskPicture?.(card, key)) as {
						images?: Record<string, unknown>;
					} | null;
					return current() ? pictureData(doc?.images?.[key]) : null;
				} catch {
					return null;
				}
			}
		}
	};
}

function pictureData(image: unknown) {
	return typeof image === 'string' &&
		image.length <= 200000 &&
		/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(image)
		? image
		: null;
}
