#!/usr/bin/env bash
set -euo pipefail

project=${1:?Usage: bash deploy.sh YOUR_CREDITED_PROJECT_ID}
region=${TAKEBACK_REGION:-asia-south1}
service=way-back

billing_enabled=$(gcloud billing projects describe "$project" --format='value(billingEnabled)')
if [[ ${billing_enabled,,} != true ]]; then
  printf 'Link this project to your buildathon billing account first.\n' >&2
  exit 1
fi

gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com aiplatform.googleapis.com --project "$project"

runtime="way-back-runtime@${project}.iam.gserviceaccount.com"
builder="way-back-build@${project}.iam.gserviceaccount.com"
gcloud iam service-accounts describe "$runtime" --project "$project" >/dev/null 2>&1 ||
  gcloud iam service-accounts create way-back-runtime --display-name='Way Back runtime' --project "$project"
gcloud iam service-accounts describe "$builder" --project "$project" >/dev/null 2>&1 ||
  gcloud iam service-accounts create way-back-build --display-name='Way Back source builds' --project "$project"
gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$runtime" --role=roles/aiplatform.user --condition=None >/dev/null
gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$builder" --role=roles/run.builder --condition=None >/dev/null

umask 077
env_dir=$(mktemp -d)
env_file="$env_dir/cloud.env"
trap 'rm -f -- "$env_file"; rmdir -- "$env_dir"' EXIT
owner_password=$(openssl rand -hex 12)
former_password=$(openssl rand -hex 12)
current_password=$(openssl rand -hex 12)
printf 'GOOGLE_CLOUD_PROJECT=%s\nGOOGLE_CLOUD_LOCATION=global\nDEMO_OWNER_PASSWORD=%s\nDEMO_OLD_EDITOR_PASSWORD=%s\nDEMO_CURRENT_EDITOR_PASSWORD=%s\n' \
  "$project" "$owner_password" "$former_password" "$current_password" > "$env_file"

gcloud run deploy "$service" --source . --project "$project" --region "$region" \
  --service-account "$runtime" --build-service-account "projects/$project/serviceAccounts/$builder" \
  --env-vars-file "$env_file" --max-instances 1 --allow-unauthenticated

printf '\nSave these temporary passwords privately for the three demo browser profiles.\n'
printf 'Recovery owner    %s\nFormer contractor %s\nCurrent editor    %s\n' \
  "$owner_password" "$former_password" "$current_password"
