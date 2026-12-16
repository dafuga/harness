import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { nativeFrameWriter } from '../../../src/services/verification-evidence/native-video-recorder-service/nativeFrames';
import { withTempDir } from '../../support/temporary';

test('NativeVideoRecorderService drops a sub-frame stale native frame and refuses a clock regression', async () => {
	await withTempDir('harness-native-frames-', (root) => {
		mkdirSync(join(root, 'raw'));
		const viewport = { width: 400, height: 240 },
			writer = nativeFrameWriter(root, viewport);
		const frame = (timestamp: number) => ({
			data: Buffer.from([timestamp % 256]),
			timestamp,
			viewportWidth: 400,
			viewportHeight: 240
		});
		for (const timestamp of [1000, 1033.2, 1032.9, 1033.2, 1066]) writer.append(frame(timestamp));
		writer.check();
		expect(writer.frames.map((item) => item.timestamp)).toEqual([1000, 1033.2, 1066]);
		expect(writer.frames.map((item) => item.file)).toEqual([
			'raw/000000.jpg',
			'raw/000001.jpg',
			'raw/000002.jpg'
		]);
		writer.append(frame(1040));
		expect(() => writer.check()).toThrow('native frame timestamps must increase');
	});
});
