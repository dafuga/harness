// @harness-uid u_ojypl7vd5g
/**
 * `card`, `phone` and `row` are the shared card appearances. `settings` draws the desktop account
 * frame of HubSettingsHomePage (696x68 row on the surface with the card line; no phone equivalence
 * claim). `about` draws the HubAboutPage frame (562x123 on the surface with the card line, and the
 * approved phone .feature surface at 600px or less). `new-device-code` draws the NewDeviceCodePage
 * frame (638x118 on the raised surface with no border, and the approved phone .code-card surface at
 * 600px or less).
 */
export type CardFrameAppearance =
	| 'card'
	| 'phone'
	| 'row'
	| 'settings'
	| 'about'
	| 'new-device-code';
