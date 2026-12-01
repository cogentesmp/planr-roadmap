#!/usr/bin/env bash
set -euo pipefail

# Poll this run only; never deploy an artifact left over from an earlier run.
endpoint="repos/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}/artifacts?name=github-pages"
for attempt in {1..12}; do
  if count=$(gh api "$endpoint" --jq '[.artifacts[] | select(.name == "github-pages" and .expired == false)] | length'); then
    if [[ "$count" == "1" ]]; then
      echo "Pages artifact is visible."
      exit 0
    fi
    if [[ "$count" != "0" ]]; then
      echo "::error::Expected one github-pages artifact; found ${count}."
      exit 1
    fi
  fi
  if (( attempt < 12 )); then
    echo "Pages artifact not yet visible (attempt ${attempt}/12); retrying in 5 seconds."
    sleep 5
  fi
done

echo "::error::The uploaded github-pages artifact did not become visible after 12 checks."
exit 1
