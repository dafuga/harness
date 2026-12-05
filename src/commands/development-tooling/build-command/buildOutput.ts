// @harness-uid u_kw7hf3onif
export function table(headers: string[], rows: string[][]) {
	const line = (cells: string[]) =>
		'| ' +
		cells.map((s) => s.replaceAll('|', '&#124;').replace(/\s+/g, ' ').trim()).join(' | ') +
		' |';
	return [line(headers), line(headers.map(() => '---')), ...rows.map(line)].join('\n');
}
