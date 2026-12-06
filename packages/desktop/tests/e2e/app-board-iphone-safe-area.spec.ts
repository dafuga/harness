import { test } from '../../../../test/support/browserTest';
import { appBoard, emulatePhoneSafeArea } from './app-board-fixture';
import {
	auditIphoneProMaxSafeArea,
	phoneProMax,
	sampleHomeWithLongSession
} from './app-board-iphone-safe-area';

test.setTimeout(60000);
test.use({ timezoneId: 'Europe/Lisbon' });

for (const scheme of ['dark', 'light'] as const) {
	test(`iPhone 16 Pro Max headers, sheets, and long chat subtitles clear safe areas (${scheme})`, async ({
		page
	}, info) => {
		await appBoard(page, 'phone', {
			scheme,
			viewport: phoneProMax,
			home: sampleHomeWithLongSession()
		});
		await emulatePhoneSafeArea(page);
		await auditIphoneProMaxSafeArea(page, info);
	});
}
