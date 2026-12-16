#!/usr/bin/env bash
set -euo pipefail

profile="${COLIMA_PROFILE:-harness-browser}"
image="${HEADLESS_RUN_IMAGE:-tracker-headless:local}"
socket="${HEADLESS_RUN_DOCKER_SOCKET:-$HOME/.colima/$profile/docker.sock}"
dl_limit_kb="${APT_DL_LIMIT_KB:-10240}"
mode="ensure"

while [ $# -gt 0 ]; do
  case "$1" in
    --check) mode="check"; shift ;;
    --rebuild) mode="rebuild"; shift ;;
    --profile) profile="$2"; socket="$HOME/.colima/$profile/docker.sock"; shift 2 ;;
    --image) image="$2"; shift 2 ;;
    --socket) socket="$2"; shift 2 ;;
    -h|--help)
      echo "Usage: setup.sh [--check|--rebuild] [--profile NAME] [--image TAG] [--socket PATH]"
      exit 0
      ;;
    *) echo "headless-setup: unknown option $1" >&2; exit 2 ;;
  esac
done

docker_cfg="$(mktemp -d)"
trap 'rm -rf "$docker_cfg"' EXIT
printf '{"auths":{}}\n' > "$docker_cfg/config.json"

docker_vm() {
  DOCKER_CONFIG="$docker_cfg" DOCKER_CONTEXT="" DOCKER_HOST="" docker --host "unix://$socket" "$@"
}

if [ "$mode" = "check" ]; then
  if [ ! -S "$socket" ]; then
    echo "headless-setup: missing Docker VM socket at $socket" >&2
    exit 1
  fi
  if ! id="$(docker_vm image inspect "$image" --format '{{.Id}}' 2>/dev/null)"; then
    echo "headless-setup: image $image is missing in VM ($socket)" >&2
    exit 1
  fi
  echo "headless-setup: ok $image ($id)"
  exit 0
fi

if [ ! -S "$socket" ]; then
  if [ -n "${HEADLESS_RUN_DOCKER_SOCKET:-}" ]; then
    echo "headless-setup: Docker socket not found at $socket" >&2
    exit 1
  fi
  colima start "$profile" \
    --cpus=2 --memory=4 --disk=20 --vm-type=vz --mount=none \
    --activate=false --ssh-config=false
fi

if [ "$mode" = "ensure" ] && id="$(docker_vm image inspect "$image" --format '{{.Id}}' 2>/dev/null)"; then
  echo "headless-setup: already present $image ($id)"
  exit 0
fi

dir="$(cd "$(dirname "$0")" && pwd)"
DOCKER_BUILDKIT=0 docker_vm build \
  --cpuset-cpus 0,1 --cpu-period 100000 --cpu-quota 200000 \
  --build-arg "APT_DL_LIMIT_KB=$dl_limit_kb" \
  -t "$image" -f "$dir/Dockerfile" "$dir"

id="$(docker_vm image inspect "$image" --format '{{.Id}}')"
echo "headless-setup: built $image ($id)"
