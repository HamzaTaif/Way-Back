# Way Back

Way Back is a fictional permit portal with editor accounts and an owner’s recovery console. The owner can contain an unexpected homepage change, restrict the former editor, restore an approved revision, and verify that permit applications survived.

The Recovery Map follows containment, restoration, reopening, and verification. The downloadable Recovery Receipt records the observed publishing responses and the permit lookup alongside the recovery checks.

## Recovery agents

Each agent makes a distinct Gemini request. The scope agent uses the investigation's structured findings, and the verification agent uses the preceding findings and measured checks. All three cite record IDs when evidence is available.

| Agent | What it checks |
| --- | --- |
| Incident Analyst | Matches the observed revision to its publishing event and identifies where evidence is missing. |
| Recovery Scope | Checks whether the approved homepage and the affected editor are the right scope for recovery. |
| Verification Agent | Reviews the restoration and permit checks. After reopening, it can review the actual `403` and `200` publishing responses. |

The agents review evidence. Server policy restricts publishing, revokes affected sessions, and checks the approved content. The owner controls reopening. If the revision has no matching eligible publishing record, the portal remains in maintenance for review.

## Update the existing GitHub project

Extract the ZIP. Copy the contents of its `way-back/` folder into the root of your existing `Way-Back` checkout, where `package.json` already lives. Keep your checkout’s `.git` directory and personal `.env` file. Start the app below to check the update before committing it.

## Run locally

Use Node.js 22.14 or newer. Run this from the folder containing `package.json`. The app uses Node.js built-ins.

```sh
npm start
```

| Screen or account | Address | Local demo password |
| --- | --- | --- |
| Public permit portal | http://localhost:4173/ | Public |
| Former contractor | http://localhost:4173/editor | `former-local-demo` |
| Current editor | http://localhost:4173/editor | `current-local-demo` |
| Recovery owner | http://localhost:4173/recovery | `owner-local-demo` |

Use separate browser profiles for the three signed-in roles so each keeps its own session. The hosted service generates three private passwords during deployment.

To run Gemini locally, copy `.env.example` to `.env`, add `GEMINI_API_KEY=your-local-key` and restart the app. Keep `.env` private. When credentials are missing, the console marks Gemini as unavailable and the server still performs its recovery checks.

## Run the judging demo

1. **Create a permit.** On the public portal, ask the judge for a fictional name. Submit the application and save the confirmation number.
2. **Publish a harmless unexpected headline.** In the former contractor’s profile, draft a headline of the judge’s choosing, show the preview, and select **Publish headline**. Reload the public portal and leave the original editor tab open.
3. **Take Back Site.** In the owner profile, select **Take Back Site**. Reload the public page to see maintenance, then watch **Recovery agents** update in the console. Follow the investigation's publishing event, the scope agent's approved revision, and the verification agent's server checks.
4. **Reopen and test access.** Select **Reopen site** and reload the public portal. Retry publishing from the former contractor's original editor tab for the HTTP `403` denial. Publish a harmless update from the current editor's profile for HTTP `200`.
5. **Finish verification.** Look up the judge’s original permit by confirmation number. With Gemini available, watch the final verification or select **Verify final results** if the button appears. Show the completed Recovery Map and download the Recovery Receipt.

Use **Reset demo** in the owner console between rehearsals to clear the fictional applications and incident and restore the original demo publishing grants. Revoked sessions stay revoked after reset, so sign the former contractor in again for the next rehearsal.

To show a case with missing evidence, reset and start recovery before anyone publishes. The portal stays in maintenance and both editor grants remain in place.

## Deploy to Google Cloud

Use the buildathon credit billing account linked to project `gdp-event-bokctl`. Open [Cloud Shell](https://shell.cloud.google.com/). Upload the ZIP and extract it into a fresh folder, or clone [Way-Back](https://github.com/HamzaTaif/Way-Back) and check out the branch containing this release. From the folder containing `deploy.sh`, run the following.

```sh
bash deploy.sh gdp-event-bokctl
```

The script checks billing, enables the required APIs, configures the build and runtime identities, and deploys one public Cloud Run service named `way-back` in `asia-south1`. Gemini uses the Cloud Run runtime service account for Vertex AI authentication. The script prints three hosted passwords. Share them with the presenters assigned to those roles.

Open the Cloud Run service URL in a fresh private window and verify that the public permit portal loads. If deployment stops on an IAM error after creating the service accounts, allow a couple of minutes for the grants to propagate before retrying. If project policy rejects the public `allUsers` grant, check which public-access method the project permits. [Cloud Run public access options](https://docs.cloud.google.com/run/docs/authenticating/public)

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

The portal, editor, and owner console share one Cloud Run service with two fictional editor accounts. The server checks publishing access on every request, including requests from a tab opened before recovery. The site, permits, evidence, and sessions live in memory and reset on restart or redeployment. Use fictional data throughout the demo.

The browser preview simulates the roles and recovery checks in your browser. Use an authenticated Cloud Run deployment to demonstrate actual server responses and live Gemini calls.
