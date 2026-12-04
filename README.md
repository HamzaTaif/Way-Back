# Way Back

Way Back helps an owner recover a fictional permit portal after an unauthorized homepage publication. It puts the public URL into maintenance, removes the former contractor’s publishing grant, restores the approved homepage and checks the newest permit confirmation. The owner previews the result and chooses when to reopen.

The Recovery Receipt records the same editor session’s actual denial and a current editor’s successful publication after reopening. Gemini on Vertex AI reads a small set of incident records and explains the evidence. The recovery rules run on the server and work when analysis is unavailable.

## Start locally

Install Node.js 22.14 or newer, then run this from the repo root. There are no dependencies to install.

```sh
npm start
```

| Screen | URL | Demo password |
| --- | --- | --- |
| Permit portal | `http://localhost:4173/` | Public |
| Former contractor | `http://localhost:4173/editor` | `former-local-demo` |
| Current editor | `http://localhost:4173/editor` | `current-local-demo` |
| Recovery owner | `http://localhost:4173/recovery` | `owner-local-demo` |

Use separate browser profiles for the three accounts so each keeps its own session. The local passwords work only in local development. With no Gemini credentials configured, the analysis panel shows the original records and explains that analysis is unavailable.

## Show the judges

1. Submit a fictional permit before the incident. Save its confirmation number.
2. As the former contractor, publish a harmless headline chosen by the judge. Refresh the public portal to verify it. Leave the editor tab open.
3. As the owner, press **Take Back Site**. Reload the public address to see maintenance. Open the publishing event, compare revisions and click **Explain incident** to run Gemini.
4. Preview the restored homepage and choose **Reopen site**. Refresh the public page. Then retry **Publish headline** in the former contractor’s original tab and publish an update as the current editor.
5. Refresh the Recovery Receipt. Show both outcomes and look up the saved permit confirmation from the public page.

**Reset demo** starts another rehearsal and clears the fictional application and incident records. To demo the missing-evidence case, reset and start recovery before anyone publishes. The portal stays in maintenance pending review, with both publishing grants intact.

## Deploy with the buildathon credits

1. Open the [GDG credit claim page](https://me.developers.google.com/benefits/claim/gdg-live-pakistan-devfest-buildathon-8). Sign in, claim the credits and capture the redemption confirmation. Google applies them to a temporary Cloud Billing account.
2. Create or select a Google Cloud project linked to that billing account. Open Cloud Shell, clone this repository and switch to the branch containing the build. Run the deployment helper from the repo root. Use your actual project ID.

   ```sh
   bash deploy.sh YOUR_CREDITED_PROJECT_ID
   ```

   The script enables the required APIs, creates identities for source builds and Vertex AI calls, and deploys a public Cloud Run service in `asia-south1`. It generates three temporary passwords and displays them in Cloud Shell. Keep them private. If your organization restricts public Cloud Run access, use a project where your team can deploy the public demo.

3. Open the Cloud Run URL and run the judging workflow. Click **Explain incident** and capture the real Gemini result next to its incident ID. In Logs Explorer, filter for `resource.type="cloud_run_revision"` and `jsonPayload.event="gemini_analysis_completed"`. Pair this with the Cloud Billing credit confirmation. If the event asks for proof of credit consumption, also capture the actual credit applied to project usage when it appears in the billing report.

Cloud Run and Vertex AI use the selected project. This prototype uses one instance and keeps demo state in memory. An instance restart or redeploy resets the site, sessions and fictional applications. The owner console and public portal share a service, with authorization checked by the server. Removing a publishing grant takes effect on the next publish request from the existing editor session.
