#!/usr/bin/env bash
# Install the br and git gtr versions the worktree tests run against (Linux x64 CI).
set -euo pipefail

BR=0.1.14
BR_SHA256=c4f4772032868d0ae2e04e4a13629951c05f14f09ba791ff70e1615cd8ebab1b
GTR=2.11.1

dir=$(mktemp -d)
curl -fsSL -o "$dir/br.tar.gz" "https://github.com/Dicklesworthstone/beads_rust/releases/download/v$BR/br-v$BR-linux_amd64.tar.gz"
echo "$BR_SHA256  $dir/br.tar.gz" | sha256sum -c -
tar -xzf "$dir/br.tar.gz" -C "$dir"
git clone -q --depth 1 --branch "v$GTR" https://github.com/coderabbitai/git-worktree-runner "$dir/gtr"

printf '%s\n' "$dir" "$dir/gtr/bin" >> "$GITHUB_PATH"
