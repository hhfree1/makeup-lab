#!/usr/bin/env bash
# Run from a private upload directory containing the project files listed below.
set -Eeuo pipefail
umask 022
cd -- "$(dirname -- "$0")"
if [[ $EUID -ne 0 || ! -f app.py || ! -f requirements.txt ]]; then
  echo "Run as root from a complete upload directory." >&2
  exit 2
fi
base=/opt/makeup-api
unit=/etc/systemd/system/makeup-api.service
account=makeupapi
if [[ -e "$unit" ]] && ! grep -qx '# Managed by makeup-api deployment' "$unit"; then
  echo "Existing service is not managed by this installer. Stopping." >&2
  exit 1
fi
if [[ ! -f "$unit" ]] && [[ ( -e $base && ! -e $base/.managed ) || -n "$(ss -H -ltn 'sport = :8000')" ]]; then
  echo "Application directory or port 8000 already in use." >&2
  exit 1
fi
if [[ -n "${1:-}" && ! "$1" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]]; then
  echo "Expected a single HTTPS origin without a path." >&2
  exit 2
fi
exec 9>/run/lock/makeup-api-deploy.lock
flock -n 9 || exit 1
if [[ ! -x /usr/bin/python3 ]] || ! dpkg-query -W -f='${Status}\n' python3-venv libgl1 libglib2.0-0 libportaudio2 ca-certificates curl 2>/dev/null | grep -cx 'install ok installed' | grep -qx 6; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    python3-venv libgl1 libglib2.0-0 libportaudio2 ca-certificates curl
fi
if ! id "$account" >/dev/null 2>&1; then
  useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$account"
fi
[[ "$(id -u "$account")" != 0 && "$(id -gn "$account")" == "$account" ]]
install -d -m 0755 "$base/releases"
touch "$base/.managed"
release=$(mktemp -d "$base/releases/build.XXXXXXXX")
chmod 0755 "$release"
install -m 0644 app.py identity.py makeup.py requirements.txt "$release/"
install -d "$release/docs" "$release/models"
install -d "$release/docs/samples"
install -m 0644 docs/{index.html,lab.css,lab.js,demo-source.jpg,demo-reference.jpg,preview-35.json,preview-75.json,preview-90.json} "$release/docs/"
install -m 0644 docs/samples/{before-35,mask-35,sample-35,{after,heat}-{35,75,90}}.jpg "$release/docs/samples/"
install -m 0644 docs/samples/lips.png "$release/docs/samples/"
if [[ -f models/w600k_mbf.onnx ]]; then
  install -m 0644 models/w600k_mbf.onnx "$release/models/"
fi
install -d -o "$account" -g "$account" "$release/.venv"
cd "$release"
runuser -u "$account" -- /usr/bin/python3 -m venv .venv
pip_cmd=(runuser -u "$account" -- .venv/bin/python -m pip --isolated --disable-pip-version-check --no-cache-dir)
for index in https://mirrors.ustc.edu.cn/pypi/simple https://pypi.org/simple; do
  if "${pip_cmd[@]}" install --only-binary=:all: --timeout 35 --retries 2 -i "$index" -r requirements.txt; then
    installed=1
    break
  fi
done
[[ "${installed:-0}" == 1 ]]
"${pip_cmd[@]}" check
chown -R root:root "$release/.venv"
if [[ -n "${1:-}" ]]; then
  printf 'CORS_ORIGINS=%s\n' "$1" > /etc/makeup-api.env
  chmod 0600 /etc/makeup-api.env
fi
cat >"$unit" <<'UNIT'
# Managed by makeup-api deployment
[Unit]
Description=Makeup classroom API on loopback
After=network.target

[Service]
User=makeupapi
Group=makeupapi
WorkingDirectory=/opt/makeup-api/current
Environment=MAKEUP_RUNTIME=ecs CORS_ORIGINS= HOME=/tmp MPLCONFIGDIR=/tmp/mpl
Environment=OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
EnvironmentFile=-/etc/makeup-api.env
ExecStart=/opt/makeup-api/current/.venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log
Restart=on-failure
RestartSec=4
NoNewPrivileges=true
PrivateDevices=true
TemporaryFileSystem=/tmp:rw,nosuid,nodev,mode=1777,size=256M
ProtectSystem=strict
ProtectHome=true
UMask=0077

[Install]
WantedBy=multi-user.target
UNIT
previous=$(readlink "$base/current" || true)
switch_release() {
  ln -s "$1" "$base/link.$$"
  mv -Tf "$base/link.$$" "$base/current"
}
switch_release "$release"
systemctl daemon-reload
systemctl enable makeup-api.service
systemctl restart makeup-api.service
for attempt in {1..30}; do
  if response=$(curl --noproxy '*' -fsS --max-time 2 http://127.0.0.1:8000/api/health 2>/dev/null) &&
     grep -q '"runtime":"ecs"' <<<"$response" && grep -q '"version":"2.2.0"' <<<"$response" &&
     curl --noproxy '*' --max-time 3 -fsS http://127.0.0.1:8000/ -o /dev/null; then
    echo "$response"
    exit 0
  fi
  sleep 1
done
journalctl -u makeup-api.service -n 15 --no-pager >&2
if [[ -n "$previous" && -d "$previous" ]]; then
  switch_release "$previous"
  systemctl restart makeup-api.service
else
  systemctl disable --now makeup-api.service
fi
exit 1
