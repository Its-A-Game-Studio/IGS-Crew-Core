# Connect the studio submission folder

The current target is [IGS Crew Submitions](https://drive.google.com/drive/folders/1LsOOBG1oa8y_XENMV7lqRGcy-fDWWi2p). This is an owner-managed My Drive folder. Deploy with its owner account. Uploads use that account’s storage and inherit folder access. A Workspace Shared Drive is also supported. Do not move existing assets or broaden sharing.

## One-time studio account setup

1. Set General access to Restricted. Limit direct and inherited access to trusted reviewers and the studio account. A direct Drive grant works independently of website membership, including after a pause or removal. Modelers can upload through the website without a folder grant.
2. Use a dedicated studio account with permission to add and trash files in the target folder, inspect its permissions, and read and write the configured Firestore database. The service runs as this account. Use a narrow IAM grant such as Cloud Datastore User scoped to the named database where possible. Never give its credentials to modelers.
3. Run `npm run drive:prepare` from the project root. This creates drive/Studio.gs from the shared GLB checks, the Firebase web configuration and drive/Code.gs. Regenerate after changes. The generated file stays outside git.
4. In [Google Apps Script](https://script.google.com/home), create a standalone project using the studio account. Paste the full contents of drive/Studio.gs into Code.gs. Under Project Settings, show the appsscript.json manifest and replace its contents with drive/appsscript.json. Save. The manifest enables Advanced Drive v3 and declares Drive, Firestore and external request scopes. For a standard Cloud project, enable the Drive and Firestore APIs in that project.
5. Run verifySetup in the editor, review the requested permissions and authorize with the studio account. Confirm the log shows the expected folder. This check reads metadata without uploading. A non-owned My Drive folder, public folder or missing permissions must be resolved before continuing.
6. Deploy as a Web app executing as the studio account. The web endpoint needs to accept anonymous HTTP requests (Anyone) because the client sends its Firebase token in the POST body. Files and script source stay private. The script validates the token and membership before file access. If your organization disallows this deployment, do not weaken its policies. Use an approved backend instead.
7. Copy the deployment URL ending in /exec into the project root .env.local as VITE_STUDIO_DRIVE_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec. Use only your own verified deployment. Restart npm run dev:https. For GitHub Pages, set the same repository Actions variable before building. Publish the updated firestore.rules to the configured named database when releasing. The Pages workflow does not publish database rules.

## Verification

Run npm run test:drive for isolated tests. They use mock Drive and Firestore responses. The sandbox permits local GLB and FBX previews only. Real end-to-end tests change Drive and Firestore, so use a dedicated test task and authorized studio accounts.

- Assign a test task, open Progress & Updates, choose a GLB or FBX up to 2,097,152 bytes and submit. Notes, screenshots and the 3D preview are optional. Texture labels are generated automatically. Check the task enters Under Review with one new revision. Keep the browser open while saving.
- Verify the owner can preview and download both formats. Request a revision and submit again. Confirm V1 and V2 both download. Test an unrelated modeler and a paused user.
- Each version creates a separate file. Metadata such as texture names is visible to workspace readers in the task feed. Drive IDs are kept in server-only submissionFiles records. Only the author or a manager/owner can fetch file bytes through the app. Deleting a task does not trash the studio archive.
- Check the task feed and Drive before retrying after a connection error. A timeout can leave a file needing manual reconciliation. For a script change deploy a new version under the existing deployment.
