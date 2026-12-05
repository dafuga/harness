Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Sign In Page | The complete approved page. | — | [View](./artboard-0.png) |
| Harness logo | The Harness brand mark at the top of the sign-in card, 72x72, followed by a thin spacer above the sign-in button. | HubSignInPage | [View](./main-0.png) |
| Google sign-in button | The primary full-width button, 344x48, with the Google icon and the label "Sign in with Google". It starts the popup sign-in flow. | HubSignInPage | [View](./main-1.png) |
| Sign-in helper text | A short line below the button reading "Use the same Google account on your phone and computer." | HubSignInPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Brand mark | A 72x72 image with the accessible label Harness, shown as the logo on the sign-in page. | Harness logo | new | — | [View](./shared-0.png) |
| Social sign-in button | A 344x48 button labeled Sign in with Google. It contains a 24x24 icon and the label text. | Google sign-in button | new | — | [View](./shared-1.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Google sign-in button controller | Loads the fixed Google Identity script and renders the popup sign-in button that starts the Google sign-in. | HubSignInPage sign-in button | packages/hub/src/components/accounts-access/login-panel/googleButton.ts | exists |
| Google sign-in action | Takes the Google credential returned by the popup and starts the signed-in browser session, then sends the user onward. | HubSignInPage sign-in button | NEW | new |
| Browser session layout | Provides the browser session and shared workspace styles around the hosted sign-in page. | HubSignInPage route | packages/hub/src/routes/+layout.ts | exists |
| Auth session cookies | Reads opaque authentication cookies and builds secure cookie headers for the session that sign-in creates. | Google sign-in action | packages/hub/src/utils/accounts-access/authCookies.ts | exists |
