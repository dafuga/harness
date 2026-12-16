import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
export const artboard = 'designs/example/Example.html';
export async function seedArtboard(root: string) {
	const dir = join(root, 'designs/example');
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(root, artboard),
		'<meta name="artboard-size" content="400x200"><main><button data-unit="SOURCE_CANARY">Send</button></main>'
	);
	await writeFile(
		join(dir, 'ButtonStates.html'),
		'<meta name="artboard-size" content="100x80"><button>Send</button>'
	);
	await writeFile(
		join(dir, 'canvas.json'),
		JSON.stringify({
			schemaVersion: 1,
			title: 'Example canvas',
			artboards: [
				{ file: 'Example.html', title: 'Example screen' },
				{ file: 'ButtonStates.html', title: 'Action button: available states' }
			]
		})
	);
}
