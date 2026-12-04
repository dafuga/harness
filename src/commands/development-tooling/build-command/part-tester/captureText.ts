// @harness-uid u_kw7hf3onif
/** How a browser draws the edges of text: in gray, or with a colour for each subpixel (LCD). */
export type TextMode = 'gray' | 'lcd';

/**
 * Chromium on Linux draws text with coloured subpixel edges on a layer it knows to be opaque and
 * in gray on any other: above a fixed layer, on a transformed one. An element cut from an
 * artboard and the same element built alone on a page then differ in every glyph though neither
 * is wrong. This switch makes Chromium draw all text in gray.
 */
export const grayTextArgs = ['--disable-lcd-text'];

/**
 * The launch options of every browser whose pictures the build measures: the plan's artboard
 * and the tester's built part. Gray text unless a picture stored with LCD text is held against.
 */
export const captureLaunch = (text: TextMode = 'gray') => ({
	args: text === 'gray' ? [...grayTextArgs] : []
});
