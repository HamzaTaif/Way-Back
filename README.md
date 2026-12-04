# Way Back

Way Back demonstrates scoped website recovery. When a former editor changes the fictional permit portal's homepage, the owner can pause publication, restore the approved page, and confirm that existing permit applications survived. The recovery receipt records the page, publishing access, and permit checks.

## Try the recovery drill

Open `/` and select **Run recovery drill**. The three-dimensional revision stack shows the affected page and permit layer as you work through the incident.

1. Inspect the unexpected headline and the permit record created for this drill.
2. Contain the incident, then review the recorded publish event and the restored revision. The drill's portal endpoint returns HTTP `503` during maintenance.
3. Reopen the approved homepage and run the final checks. The former editor receives HTTP `403`, the current editor receives HTTP `200`, and the original permit is available for lookup.
4. Try the missing-evidence scenario to see why recovery stays on hold when the publication record cannot justify revoking access.

The drill uses fictional records isolated to your browser session. It calls the recovery server for the checks and runs without a Gemini key. Open `/portal` for the sample permit portal or `/recovery` for the signed-in owner experience.

## Recovery agents

Each agent makes a distinct Gemini request. The scope agent uses the investigation's structured findings, and the verification agent uses the preceding findings and measured checks. All three cite record IDs when evidence is available.

| Agent | What it checks |
| --- | --- |
| Incident Analyst | Matches the observed revision to its publishing event and identifies where evidence is missing. |
| Recovery Scope | Checks whether the approved homepage and the affected editor are the right scope for recovery. |
| Verification Agent | Reviews the restoration and permit checks. After reopening, it can review the actual `403` and `200` publishing responses. |

The agents review evidence. Server policy restricts publishing, revokes affected sessions, and checks the approved content. The owner controls reopening. If the revision has no matching eligible publishing record, the portal remains in maintenance for review.

## Update the existing Render site

1. Extract the ZIP. Copy the contents of its `way-back/` folder into your existing `Way-Back` checkout, alongside `package.json`. Keep your `.git` directory and local `.env` file.
2. Run `npm start` using the local instructions below. Try a complete drill and the missing-evidence case. Commit the updated files and push to the branch connected to your Render service.
3. Open your existing service's **Deploys** page. Render starts a build if auto-deploy is enabled for the linked branch. If a build has not started, choose **Manual Deploy → Deploy latest commit**. Keep the service's existing environment variables. [Render deploy documentation](https://render.com/docs/deploys)
4. After the deploy reaches **Live**, open [your Way Back site](https://way-back.onrender.com/) and run the drill. The landing page is the first screen, and the sample portal is at `/portal`.

## Run locally

Use Node.js 22.14 or newer. Run this from the folder containing `package.json`. The app uses Node.js built-ins.

```sh
npm start
```

| Screen or account | Address | Local demo password |
| --- | --- | --- |
| Landing and recovery drill | http://localhost:4173/ | Public |
| Sample permit portal | http://localhost:4173/portal | Public |
| Former contractor | http://localhost:4173/editor | `former-local-demo` |
| Current editor | http://localhost:4173/editor | `current-local-demo` |
| Recovery owner | http://localhost:4173/recovery | `owner-local-demo` |

Use separate browser profiles for the three signed-in roles so each keeps its own session. On your existing Render service, use the configured demo passwords. The local passwords above apply to development.

To run Gemini locally, copy `.env.example` to `.env`, add `GEMINI_API_KEY=your-local-key` and restart the app. Keep `.env` private. When credentials are missing, the console marks Gemini as unavailable and the server still performs its recovery checks.

## Run the signed-in judging workflow

1. **Create a permit.** On `/portal`, ask the judge for a fictional name. Submit the application and save the confirmation number.
2. **Publish a harmless unexpected headline.** In the former contractor’s profile, draft a headline of the judge’s choosing, show the preview, and select **Publish headline**. Reload the public portal and leave the original editor tab open.
3. **Take Back Site.** In the owner profile, select **Take Back Site**. Reload the public page to see maintenance, then watch **Recovery agents** update in the console. Follow the investigation's publishing event, the scope agent's approved revision, and the verification agent's server checks.
4. **Reopen and test access.** Select **Reopen site** and reload the public portal. Retry publishing from the former contractor's original editor tab for the HTTP `403` denial. Publish a harmless update from the current editor's profile for HTTP `200`.
5. **Finish verification.** Look up the judge’s original permit by confirmation number. With Gemini available, watch the final verification or select **Verify final results** if the button appears. Show the completed Recovery Map and download the Recovery Receipt.

Use **Reset demo** in the owner console between rehearsals to clear the fictional applications and incident and restore the original demo publishing grants. Revoked sessions stay revoked after reset, so sign the former contractor in again for the next rehearsal.

To show a case with missing evidence, reset and start recovery before anyone publishes. The portal stays in maintenance and both editor grants remain in place.

## Optional Google Cloud deploy

Use the buildathon credit billing account linked to project `gdp-event-bokctl`. Open [Cloud Shell](https://shell.cloud.google.com/). Upload the ZIP and extract it into a fresh folder, or clone [Way-Back](https://github.com/HamzaTaif/Way-Back) and check out the branch containing this release. From the folder containing `deploy.sh`, run the following.

```sh
bash deploy.sh gdp-event-bokctl
```

The script checks billing, enables the required APIs, configures the build and runtime identities, and deploys one public Cloud Run service named `way-back` in `asia-south1`. Gemini uses the Cloud Run runtime service account for Vertex AI authentication. The script prints three hosted passwords. Share them with the presenters assigned to those roles.

Open the Cloud Run service URL in a fresh private window and run the drill. If deployment stops on an IAM error after creating the service accounts, allow a couple of minutes for the grants to propagate before retrying. If project policy rejects the public `allUsers` grant, check which public-access method the project permits. [Cloud Run public access options](https://docs.cloud.google.com/run/docs/authenticating/public)

### Collect evidence of credit and Gemini usage

- Keep the GDG redemption confirmation or the Cloud Billing credit view for the linked billing account. If the event asks for actual credit consumption, capture the credit applied to project usage when it appears in the billing report.
- Run the workflow on the Cloud Run URL. Save the agent cards and Recovery Receipt for the incident shown in the console.
- In Logs Explorer, use the following filter and compare the incident ID with the console. A log entry for each role confirms that Gemini returned a response that passed output validation.

```text
resource.type="cloud_run_revision"
resource.labels.service_name="way-back"
jsonPayload.event="gemini_recovery_agent_completed"
```

## Demo limits

The app runs as one Node.js service. The server checks publishing access on every request, including requests from a tab opened before recovery. Drill state, permits, evidence, and sessions live in memory and reset on restart or redeployment. Use fictional data throughout the demo.

The browser preview simulates the roles and recovery checks in your browser. Use an authenticated Cloud Run deployment to demonstrate actual server responses and live Gemini calls.
