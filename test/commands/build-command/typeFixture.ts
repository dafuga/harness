/*
 * The hero of the approved HubAboutPage design (run XqhrQL, crop main-1), cut down to the three
 * texts its built part drew wrong and passed every row on: an eyebrow line at weight 600 with
 * wide tracking, a heading with a tight line height, and a highlight inside the heading that
 * wraps onto a second line with its decoration cloned. The contract held "bold", a size and one
 * box around both lines, so the part was built at 700 with narrow tracking, a looser line
 * height and a highlight cut at the line break. The phone artboard is its own layout.
 */
const words = {
	eyebrow: 'FOR PEOPLE WHO BUILD',
	title: 'Build with agents.',
	mark: 'Ship what you can prove.'
};
export const typeWords = words;

const markup = (eyebrow: string, title: string, mark: string) =>
	`<div class="hero"><p class="${eyebrow}">${words.eyebrow}</p>` +
	`<h1 class="${title}">${words.title} <span class="${mark}">${words.mark}</span></h1></div>`;

const board = (size: string, css: string) =>
	`<!doctype html><html><head><meta name="artboard-size" content="${size}" /><style>` +
	`body { margin: 0; font: 15px/1.5 sans-serif; color: #0d1a26; background: #fff; } ${css}` +
	`</style></head><body>${markup('eyebrow', 'title', 'hl')}</body></html>`;

const desktopCss = `.hero { width: 300px; }
.eyebrow { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: .08em; color: #6b4a00; }
.title { margin: 14px 0 0; font-size: 46px; line-height: 1.1; font-weight: 700; letter-spacing: -.02em; }
.hl { background: #fbebbc; color: #6b4a00; border-radius: 6px; padding: 0 6px;
box-decoration-break: clone; -webkit-box-decoration-break: clone; }`;

const phoneCss = `.hero { width: 200px; }
.eyebrow { margin: 0 0 8px; font-size: 11px; line-height: 14px; font-weight: 700; letter-spacing: .08em; color: #6b4a00; }
.title { margin: 0 0 10px; font-size: 26px; line-height: 1.15; font-weight: 800; letter-spacing: -.01em; }
.hl { background: #fbebbc; color: #6b4a00; border-radius: 6px; padding: 0 4px;
-webkit-box-decoration-break: clone; box-decoration-break: clone; }`;

/** The approved desktop artboard: e1 the hero, e2 the eyebrow, e3 the heading, e4 its highlight. */
export const typeArtboard = board('800x600', desktopCss);
/** The approved phone artboard of the same hero: smaller, heavier, the highlight padded 4px. */
export const phoneTypeArtboard = board('390x844', phoneCss);

/** A built part in the artboard's own font family: its texts wrap where the artboard's do. */
const built = (css: string) =>
	`<style>.hero { font-family: sans-serif; } ${css}</style>${markup('k', 't', 'a')}`;

const rightDesktop = `.hero { width: 300px; } .k, .t { margin: 0; }
.k { font-size: 12px; font-weight: 600; letter-spacing: 0.08em; line-height: 1.5; color: #6b4a00; }
.t { margin-top: 14px; font-size: 46px; line-height: 1.1; font-weight: 700; letter-spacing: -0.02em; color: #0d1a26; }
.a { background: #fbebbc; color: #6b4a00; border-radius: 6px; padding: 0 6px;
box-decoration-break: clone; -webkit-box-decoration-break: clone; }`;

/** Candidate 6fcddcb65a: bold for bold, narrow tracking, looser lines, the highlight not cloned. */
const wrongDesktop = `.hero { width: 300px; } .k, .t { margin: 0; }
.k { font-size: 12px; font-weight: 700; letter-spacing: 0.02em; line-height: 1.4; color: #6b4a00; }
.t { margin-top: 14px; font-size: 46px; line-height: 1.15; font-weight: 700; letter-spacing: -0.02em; color: #0d1a26; }
.a { background: #fbebbc; color: #6b4a00; border-radius: 6px; padding: 0 6px; }`;

const rightPhone = `.hero { width: 200px; } .k, .t { margin: 0 0 8px; }
.k { font-size: 11px; line-height: 14px; font-weight: 700; letter-spacing: 0.08em; color: #6b4a00; }
.t { font-size: 26px; line-height: 1.15; font-weight: 800; letter-spacing: -0.01em; color: #0d1a26; }
.a { background: #fbebbc; color: #6b4a00; border-radius: 6px; padding: 0 4px;
box-decoration-break: clone; -webkit-box-decoration-break: clone; }`;

/** The same candidate at the phone size: only its two font sizes change there. */
const wrongPhone = `.hero { width: 200px; } .k, .t { margin: 0 0 8px; }
.k { font-size: 11px; font-weight: 700; letter-spacing: 0.02em; line-height: 1.4; color: #6b4a00; }
.t { font-size: 30px; line-height: 1.15; font-weight: 700; letter-spacing: -0.02em; color: #0d1a26; }
.a { background: #fbebbc; color: #6b4a00; border-radius: 6px; padding: 0 6px; }`;

export const builtType = {
	desktop: { right: built(rightDesktop), wrong: built(wrongDesktop) },
	phone: { right: built(rightPhone), wrong: built(wrongPhone) }
};

/** What the contract stage must read from the desktop artboard for the eyebrow and the heading. */
export const designed = {
	eyebrow: {
		...{ colour: 'rgb(107,74,0)', fontSize: 12, fontWeight: 600 },
		...{ letterSpacing: 0.96, lineHeight: 18 }
	},
	title: {
		...{ colour: 'rgb(13,26,38)', fontSize: 46, fontWeight: 700 },
		...{ letterSpacing: -0.92, lineHeight: 50.6 }
	}
};

/** The same eyebrow as the candidate drew it: one weight step, a quarter of the tracking. */
export const candidate = {
	eyebrow: { ...designed.eyebrow, fontWeight: 700, letterSpacing: 0.24, lineHeight: 16.8 }
};

/** The highlight's box as the artboard draws it: two line fragments, each drawn whole. */
export const markBox = {
	...{ width: 470, height: 105, background: 'rgb(251,235,188)', radius: 6 },
	...{ padding: [0, 6, 0, 6], colour: 'rgb(107,74,0)', fontSize: 46, fontWeight: 700 },
	...{ letterSpacing: -0.92, lineHeight: 50.6 },
	fragments: { count: 2, clone: true, radius: 6, padding: [0, 6, 0, 6] }
};

/** The three texts as the phone artboard draws them. */
export const phoneDesigned = {
	eyebrow: { fontSize: 11, fontWeight: 700, letterSpacing: 0.88, lineHeight: 14 },
	title: { fontSize: 26, fontWeight: 800, letterSpacing: -0.26, lineHeight: 29.9 },
	mark: {
		...{ fontSize: 26, fontWeight: 800, letterSpacing: -0.26, lineHeight: 29.9 },
		fragments: { count: 2, clone: true, radius: 6, padding: [0, 4, 0, 4] }
	}
};
