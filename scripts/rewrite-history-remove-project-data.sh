#!/usr/bin/env bash
# Rehearses removal of personal project-sample data from Git history.
#
# DEFAULT BEHAVIOUR: works only on a throwaway mirror clone in a temp directory,
# rewrites it, verifies it, and prints a report. It NEVER pushes and never touches
# the repository it was started from or origin.
#
# Publishing a rewritten history (force-push) is a separate, manual, owner-authorized
# step. Do not run it until project data has been migrated to private storage AND
# the public tree no longer reads public/data/projects/. See the printed checklist.
#
# Usage: scripts/rewrite-history-remove-project-data.sh [source-repo-path]

set -euo pipefail

SRC="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
PATHS=("public/data/projects")   # add more paths only after review
WORK="$(mktemp -d /tmp/lx-history-rehearsal-XXXX)"
MIRROR="$WORK/mirror.git"

echo "Source:  $SRC"
echo "Mirror:  $MIRROR (throwaway, nothing is pushed)"
git clone -q --mirror "$SRC" "$MIRROR"

before=$(git --git-dir="$MIRROR" rev-list --all --count)
echo "Commits before: $before"

cd "$MIRROR"
args=()
for p in "${PATHS[@]}"; do args+=("git rm -r -q --cached --ignore-unmatch $p"); done
FILTER_BRANCH_SQUELCH_WARNING=1 git filter-branch -f \
  --index-filter "${args[*]}" -- --all >"$WORK/filter.log" 2>&1

# Drop the backup refs filter-branch creates, otherwise the old objects stay reachable.
git for-each-ref --format='%(refname)' refs/original | xargs -r -n1 git update-ref -d
git reflog expire --expire=now --all
git gc -q --prune=now

after=$(git rev-list --all --count)
leftover=$(git log --all --name-only --pretty=format: | grep -c "^${PATHS[0]}/" || true)
head_leftover=$(git ls-tree -r HEAD --name-only | grep -c "^${PATHS[0]}/" || true)

echo "Commits after:  $after"
echo "Files at removed paths, any commit: $leftover"
echo "Files at removed paths, HEAD:       $head_leftover"
echo "Mirror kept at: $MIRROR (delete when finished)"

if [ "$before" != "$after" ] || [ "$leftover" != "0" ] || [ "$head_leftover" != "0" ]; then
  echo "REHEARSAL FAILED: do not proceed." >&2
  exit 1
fi

cat <<'CHECKLIST'

REHEARSAL PASSED. Before any real force-push, all of these must be true:
  [ ] Owner has explicitly authorized rewriting history on origin (in chat, per action).
  [ ] Project samples are served from private storage and the public tree no longer loads public/data/projects/.
  [ ] A verified backup of the removed data exists outside the repository.
  [ ] Every open branch and pull request has been noted; collaborators must re-clone after the rewrite.
  [ ] Cloudflare Pages and the live site were checked after the change on the preview deployment.
CHECKLIST
