#!/usr/bin/env bash
# usage: push-retry.sh <branch>   (run inside the checkout whose HEAD holds the commit to publish)
# Pushes HEAD to origin/<branch>, rebasing onto the remote and retrying up to 5 times.
# Fails (never silently drops the commit) on rebase conflict or if HEAD is not in origin/<branch> afterwards.
set -u
branch="$1"
for i in 1 2 3 4 5; do
  if git push origin "HEAD:refs/heads/$branch"; then
    git fetch origin "$branch"
    if git merge-base --is-ancestor HEAD "origin/$branch"; then exit 0; fi
    echo "pushed commit is not in origin/$branch"; exit 1
  fi
  git fetch origin "$branch" || continue
  if ! git rebase "origin/$branch"; then
    git rebase --abort
    echo "rebase onto origin/$branch failed"; exit 1
  fi
done
echo "push to $branch failed after 5 attempts"; exit 1
