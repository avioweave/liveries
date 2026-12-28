#!/usr/bin/env bash
# Publish the gallery site to GitHub Pages: build dist/ and force-push it as a single-commit orphan branch
# `gh-pages` to the `github` remote. Every publish replaces the branch with one fresh commit, so the history never
# piles up PNGs. Pages serves the branch as is (legacy Pages, source gh-pages, path /); no Actions workflow is used.
#
#   npm run publish:pages              build, check, push
#   REMOTE=other npm run publish:pages push to another remote
#   DRY_RUN=1 npm run publish:pages    build and check, make the commit, do not push
#
# It stops before pushing if:
#   * any commit on main contains .github/workflows/ (GitHub rejects such pushes without the workflow scope),
#   * the site contains a forbidden string (local paths, private host names, loopback addresses),
#   * any file is 100 MB or more, or the site is 1 GB or more (GitHub's limits).
set -euo pipefail
cd "$(dirname "$0")/.."
REMOTE="${REMOTE:-github}"
SITE=dist

fail () { echo "publish-pages: $*" >&2; exit 1; }

if [ -n "$(git log --format= --name-only main -- .github/workflows)" ]; then
  fail "a commit on main contains .github/workflows/; GitHub will reject the push"
fi

npm run build --silent
[ -f "$SITE/catalog.json" ] || fail "no $SITE/catalog.json after the build"
[ ! -e "$SITE/.github" ] || fail "$SITE contains .github/"

# Strings that must never be published (assembled from parts so this script does not match itself).
forbidden=("/ho""me/" "tail""4cc93a" ".ts"".net" "127.0""0.1" "local""host:")
for word in "${forbidden[@]}"; do
  if grep -rIlF -- "$word" "$SITE" >/dev/null; then
    grep -rIlF -- "$word" "$SITE" | head -5 >&2
    fail "forbidden string '$word' in the site"
  fi
done

big=$(find "$SITE" -type f -size +99M | head -1)
[ -z "$big" ] || fail "file too large for GitHub: $big"
total=$(du -sb "$SITE" | cut -f1)
[ "$total" -lt 1000000000 ] || fail "site is $total bytes, over the 1 GB Pages limit"

version=$(node -p "require('./package.json').version")
source=$(git rev-parse --short HEAD)
# The site commit uses the source commit's author as author and committer.
author_name=$(git log -1 --format=%an)
author_email=$(git log -1 --format=%ae)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -a "$SITE"/. "$work"/
touch "$work/.nojekyll"
cd "$work"
git init -q -b gh-pages
# No background auto-gc: it races the explicit `git gc` below ("gc is already running") and fails the publish.
git config gc.auto 0
git config gc.autoDetach false
git add -A
export GIT_AUTHOR_NAME="$author_name" GIT_AUTHOR_EMAIL="$author_email"
export GIT_COMMITTER_NAME="$author_name" GIT_COMMITTER_EMAIL="$author_email"
printf 'Site for AvioWeave Liveries %s (built from %s)\n\nRevert: publish an older build with scripts/publish-pages.sh\n' "$version" "$source" > "$work/.git/COMMIT_MSG"
git commit -q -F "$work/.git/COMMIT_MSG"
git gc -q
pack=$(git count-objects -v | awk '/size-pack/ {print $2}')
echo "gh-pages commit $(git rev-parse --short HEAD): $(git ls-files | wc -l) files, site $((total / 1000000)) MB, packed $((pack / 1024)) MB"
if [ -n "${DRY_RUN:-}" ]; then echo "DRY_RUN: not pushing"; exit 0; fi
url=$(git -C "$OLDPWD" remote get-url "$REMOTE")
git push -q --force "$url" gh-pages:gh-pages
echo "pushed gh-pages to $REMOTE"
