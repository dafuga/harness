// @harness-uid u_kw7hf3onif
import { table } from './buildOutput';
import type { PlanSizes, SizeView } from './designSizePictures.types';
import { sizeNames, themeNames } from './designSizes';

const columns = sizeNames.flatMap((size) => themeNames.map((theme) => ({ size, theme })));
const picture = (view: SizeView, image: (file: string) => string) =>
	view.image ? image(view.image) : `not pictured: ${view.why}`;

/** Pure: the plan's report of every size in both themes: the page at each, then every part's crops. */
export function sizeTables(sizes: PlanSizes | undefined, image: (file: string) => string) {
	if (!sizes) return [];
	return [
		'',
		'Sizes and themes',
		table(
			['Size', 'Theme', 'Artboard', 'Viewport', 'Page picture'],
			sizes.views.map((view) => [
				view.size,
				view.theme,
				view.artboard ?? '—',
				view.viewport ?? '—',
				picture(view, image)
			])
		),
		'',
		'Part pictures by size and theme',
		table(
			['Part', ...columns.map(({ size, theme }) => `${size} ${theme}`)],
			sizes.parts.map(({ part, images }) => [
				part,
				...columns.map(({ size, theme }) => {
					const file = images[size]?.[theme];
					return file ? image(file) : '—';
				})
			])
		)
	];
}
