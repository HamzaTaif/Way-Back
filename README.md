# Way Back

Way Back is a fictional permit portal with an editor and an owner’s recovery console. The demo shows that an owner can restore an approved homepage, preserve permit submissions, and revoke a former contractor’s publishing access while a current editor can still publish.

The Recovery Receipt shows the checks the server actually performed. Gemini on Vertex AI explains the incident evidence, while the server makes and enforces every recovery decision.

The Recovery Map is a four-stop route through containment, restoration, reopening, and verification. Select a stop to inspect its own evidence. The public portal shows the walkthrough, and the owner console updates the map from the running incident.

## Update the existing GitHub project

Extract the ZIP. Copy the contents of its `way-back/` folder into the root of your existing `Way-Back` checkout, where `package.json` already lives. Leave your checkout’s `.git` directory and personal `.env` file in place. Start the app below to check the update before committing it.

## Run locally

Open the extracted ZIP folder, or the GitHub checkout containing this release. With Node.js 22.14 or newer, run the following from the folder containing `package.json`. There are no dependencies to install.

```sh
npm start
```

| Screen or account | Address | Local demo password |
| --- | --- | --- |
| Public permit portal | http://localhost:4173/ | Public |
| Former contractor | http://localhost:4173/editor | `former-local-demo` |
| Current editor | http://localhost:4173/editor | `current-local-demo` |
| Recovery owner | http://localhost:4173/recovery | `owner-local-demo` |

Use three separate browser profiles for the three signed-in roles. The passwords in the table are for local development. The hosted service uses three private passwords generated at deployment. If Gemini is unconfigured locally, the console still shows the publishing evidence and the recovery flow still works.

## Run the judging demo

1. **Submit a permit.** Ask a judge to submit an application with a fictional name and save the confirmation number.
2. **Publish the unexpected headline.** In the former contractor profile, draft a harmless headline of the judge’s choosing. Show the preview, select **Publish headline**, and reload the public portal. Leave the original editor tab open.
3. **Recover.** In the owner profile, select **Take Back Site** and show the Recovery Map moving through maintenance and restoration. Reload the public address to show the maintenance page. Select the restoration stop to see the revision IDs, then open the evidence and choose **Explain incident** to run Gemini.
4. **Reopen and test access.** Select **Reopen site** and reload the public portal to show the restored homepage. Retry publishing in the former contractor’s original editor tab and show the actual HTTP `403` denial. Publish a harmless update from the current editor’s profile and show HTTP `200` on the Recovery Receipt.
5. **Verify the permit survived.** Show the completed Recovery Map and Recovery Receipt. Look up the judge’s original confirmation number, then download the receipt if the judge wants a copy.

Use **Reset demo** in the owner console between rehearsals. It clears the fictional applications and incident and restores the original publishing grants. To demonstrate an incident with missing evidence, reset and start recovery before anyone publishes. The portal stays in maintenance for review and neither publishing grant changes.

## Deploy to Google Cloud

Use the buildathon credit billing account linked to project `gdp-event-bokctl`. Open [Cloud Shell](https://shell.cloud.google.com/). Upload the ZIP and extract it into a fresh folder, or clone [Way-Back](https://github.com/HamzaTaif/Way-Back) and check out the branch containing this release. From the folder containing `deploy.sh`, run the following.

```sh
bash deploy.sh gdp-event-bokctl
```

The script checks billing, enables the required APIs, configures the build and runtime identities, and deploys one public Cloud Run service named `way-back` in `asia-south1`. It prints the three hosted passwords. Share those only with the presenters assigned the corresponding roles.

Open the Cloud Run service URL in a fresh private window and verify that the public permit portal loads. If deployment stops on an IAM error after creating the service accounts, allow a couple of minutes for the grants to propagate before retrying. If project policy rejects the public `allUsers` grant, check which public-access method the project permits. [Cloud Run public access options](https://docs.cloud.google.com/run/docs/authenticating/public)

### Collect evidence of credit and Gemini usage

- Keep the GDG redemption confirmation or Cloud Billing credit view for the linked billing account. If the event asks for actual credit consumption, capture the credit applied to project usage in the billing report when it appears.
- Run the workflow on the Cloud Run URL and select **Explain incident**. Capture the Gemini result with the incident ID. In Logs Explorer, use the following filter and confirm the incident ID matches the console. The event is emitted after an explanation returns and its source references pass validation.

```text
resource.type="cloud_run_revision"
resource.labels.service_name="way-back"
jsonPayload.event="gemini_analysis_completed"
```

## Demo limits

The portal, editor, and owner console share a Cloud Run service. The server enforces access on each publish request, including a request from a tab that was opened before the grant changed. This is a single-instance prototype. The site, fictional permits, publishing evidence, and sessions live in memory and reset on a restart or redeployment. Use fictional data throughout the demo.
