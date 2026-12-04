const badge = (at: string, text: string) =>
	`<mark aria-label="Status badge" style="position:absolute;${at};width:22px;height:10px;padding:1px 4px;font-size:8px;line-height:10px;background:#def">${text}</mark>`;
const heading = (tag: string, size: string, text: string) =>
	`<${tag} aria-label="Section heading" style="margin:${size};padding:1px 0;font-size:8px;line-height:10px">${text}</${tag}>`;
/**
 * Shared parts drawn in several places of the example board: four like badges scattered over it,
 * and three different headings stacked with other content and empty space between them.
 */
export const repeatedParts =
	badge('left:300px;top:252px', 'New') +
	badge('left:352px;top:270px', 'Due') +
	badge('left:312px;top:290px', 'Late') +
	badge('left:358px;top:306px', 'Fine') +
	'<div style="position:absolute;left:300px;top:326px;width:88px;font-size:6px;line-height:8px">' +
	heading('h3', '0;width:40px', 'Alpha') +
	'<q style="display:block;height:20px">Rows of the first block</q>' +
	heading('h4', '0 0 24px;width:60px', 'Beta') +
	heading('h5', '0', 'Gamma') +
	'</div>';
