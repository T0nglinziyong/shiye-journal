#!/usr/bin/env bash
# Run as the same unprivileged account as shiye-compute, from the server checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$(pwd -P)"
node_path="$(command -v node)"
env_file="$HOME/.config/shiye-compute/worker.env"
unit_dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
[[ -r "$env_file" ]] || { echo 'Missing worker.env' >&2; exit 1; }
[[ "$("$node_path" -p 'process.versions.node.split(".")[0]')" -ge 24 ]] || { echo 'Node 24+ required' >&2; exit 1; }
for path in "$root" "$node_path" "$env_file"; do
  case "$path" in *'%'*|*'"'*|*'$'*|*'\'*|*$'\n'*) echo 'Unsupported path for systemd' >&2; exit 1;; esac
done
"$node_path" --env-file="$env_file" compute-server/matching-profiles.mjs --check
mkdir -p "$unit_dir"
unit=shiye-matching-profiles.service
temporary="$(mktemp "$unit_dir/matching.XXXXXXXX")"
trap 'rm -f "$temporary"' EXIT
cat > "$temporary" <<UNIT
[Unit]
Description=Shiye matching profiles
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
StateDirectory=shiye-compute-activity
StateDirectoryMode=0700
WorkingDirectory=$root
EnvironmentFile=$env_file
ExecStart="$node_path" compute-server/matching-profiles.mjs --watch
Restart=on-failure
RestartSec=30
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=read-only
PrivateTmp=true

[Install]
WantedBy=default.target
UNIT
mv "$temporary" "$unit_dir/$unit"
systemctl --user daemon-reload
systemctl --user enable "$unit"
systemctl --user restart "$unit"
systemctl --user is-active "$unit"
