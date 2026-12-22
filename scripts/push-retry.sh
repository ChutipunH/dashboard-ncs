#!/usr/bin/env bash
# usage: push-retry.sh <branch>   (run inside the checkout whose HEAD holds the commit to publish)
# Pushes HEAD to origin/<branch>, rebasing onto the remote and retrying up to 12 times.
# Power Automate sends a batch as several parts at once, so several runs push to inbox in the same
# second; after a lost race each run waits a random 1-6 s, so they stop colliding in lockstep.
# Fails (never silently drops the commit) on rebase conflict or if HEAD is not in origin/<branch> afterwards.
set -u
branch="$1"
tries=12
for i in $(seq 1 $tries); do
  if git push origin "HEAD:refs/heads/$branch"; then
    git fetch origin "$branch"
    if git merge-base --is-ancestor HEAD "origin/$branch"; then exit 0; fi
    echo "pushed commit is not in origin/$branch"; exit 1
  fi
  sleep $(( RANDOM % 6 + 1 ))
  git fetch origin "$branch" || continue
  if ! git rebase "origin/$branch"; then
    git rebase --abort
    echo "rebase onto origin/$branch failed"; exit 1
  fi
done
echo "push to $branch failed after $tries attempts"; exit 1
