import type { PrototypeImportSummary } from './prototypeReview.types';

export {
	planProgress,
	planCard,
	planCards,
	collectMaps,
	linkedMaps,
	buildMapSegments,
	formatMapReadAt,
	isValidMapProgress,
	planOwner,
	planPictures
} from './plansView';
export type { MapSummary, MapSegmentState, ValidMapProgress } from './plansView';

export function initialProjectPlans(imports: readonly PrototypeImportSummary[]) {
	const current = new Map(imports.map((item) => [item.project, item]));
	return Array.from(current.values(), (prototype) => ({
		id: 'initial:' + prototype.project,
		title: prototype.name + ' · Initial plan',
		prototype,
		sections: ['Prototype', 'Pages', 'Components', 'Factories'] as const
	}));
}
