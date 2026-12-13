<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/bb608d3c-9c2a-4d88-ab77-ff1e6fc0aa83

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## HTTPS development

Use Node 22.12+ and OpenSSL (included with Git for Windows in the default installation). Run npm ci on a fresh checkout. Both HTTPS commands generate a self-signed localhost certificate in node_modules/.igs-local and bind only to localhost. A browser may prompt about the local certificate. Stop each process with Ctrl+C.

### Real Google login and live data

Run `npm run dev:https` and open https://localhost:3443. This uses the configured Firebase project and its deployed rules. All writes affect the live workspace. If Firebase reports auth/unauthorized-domain, add localhost under Authentication > Settings > Authorized domains in the Firebase console for the intended project. Enter the hostname without a port or protocol.

### Isolated roles and removal tests

Use Firebase CLI and JDK 21+ on PATH. Run `npm run emulators` in one terminal. Wait for both emulators to be ready, then run `npm run dev:sandbox` in another and open https://localhost:3444. Emulator downloads need internet access on first run. This mode uses demo-igs-crew, the default local Firestore database, and the working copy of firestore.rules. Data is temporary.

1. In the simulated Google popup, create a test user with the BOOTSTRAPPED_OWNER_EMAIL from src/types/models.ts. No real Google credentials are needed.
2. Invite a test email. In a separate browser profile, sign in with that test email, accept the invitation and verify access.
3. Pause the member and confirm access stops. Restore and sign in again. Remove them via Studio Roster or delete their accepted invitation. Confirm both rows disappear and sign-in no longer grants workspace access.
4. Send a fresh invitation to test rejoining. Try a manager account to confirm that only owners can remove accepted members.

Deploying the website does not deploy Firestore rules. Review and publish the rules to the configured named database separately when releasing.

## Studio Drive submissions

Run `npm run drive:prepare` and follow [the Drive setup guide](drive/README.md). Keep the deployment URL under studio control. The app sends Firebase ID tokens to this URL. The local sandbox disables the Drive service.
