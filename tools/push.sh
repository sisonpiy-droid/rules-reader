#!/usr/bin/env bash
# Creates the public repo, pushes the source, and publishes the static build to
# GitHub Pages from a gh-pages branch. Usage: tools/push.sh <path-to-token-file> [repo-name]
set -euo pipefail

TOKEN_FILE="${1:?path to a file containing the token}"
REPO="${2:-rules-reader}"
SRC=/workspace/rules-reader
API=https://api.github.com

TOKEN="$(cat "$TOKEN_FILE")"
AUTH=(-H "Authorization: Bearer ${TOKEN}" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2022-11-28")

USER_JSON="$(curl -sS "${AUTH[@]}" "$API/user")"
OWNER="$(printf '%s' "$USER_JSON" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("login",""))')"
if [ -z "$OWNER" ]; then
  echo "token did not authenticate" >&2
  exit 1
fi
echo "owner=$OWNER"

# create the repo if it is not there yet
CODE="$(curl -sS -o /tmp/gh_repo.json -w '%{http_code}' "${AUTH[@]}" "$API/repos/$OWNER/$REPO")"
if [ "$CODE" != "200" ]; then
  curl -sS -o /tmp/gh_create.json -w 'create:%{http_code}\n' "${AUTH[@]}" -X POST "$API/user/repos" \
    -d "{\"name\":\"$REPO\",\"private\":false,\"description\":\"An agent that reads a competition listing and returns the deadline that actually matters, the real deliverables and the page's contradictions.\"}"
fi

cd "$SRC"
git remote remove origin 2>/dev/null || true
git remote add origin "https://x-access-token:${TOKEN}@github.com/${OWNER}/${REPO}.git"
git branch -M main 2>/dev/null || true
git push -f origin main

# publish the static build to gh-pages so Pages can serve it from a branch root
TMP="$(mktemp -d)"
cp -r "$SRC/public/." "$TMP/"
cd "$TMP"
git init -q
git checkout -q -b gh-pages
git add -A
git -c user.email=build@local -c user.name=build commit -qm "Rules Reader static build"
git push -f "https://x-access-token:${TOKEN}@github.com/${OWNER}/${REPO}.git" gh-pages

# turn Pages on, from gh-pages
curl -sS -o /tmp/gh_pages.json -w 'pages:%{http_code}\n' "${AUTH[@]}" -X POST "$API/repos/$OWNER/$REPO/pages" \
  -d '{"source":{"branch":"gh-pages","path":"/"}}' || true

echo "repo=https://github.com/$OWNER/$REPO"
echo "pages=https://$OWNER.github.io/$REPO/"
