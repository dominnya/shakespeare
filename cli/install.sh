#!/bin/sh
# Downloads the shakespeare command for this machine and runs
# `shakespeare install`, which sets up Docker and Shakespeare.
#
#   curl -fsSL https://github.com/dominnya/shakespeare/releases/latest/download/install.sh | sh
#
# Arguments after `sh -s --` are passed to `shakespeare install`, e.g.
#   ... | sh -s -- --url https://share.example.com
# Set SHAKESPEARE_VERSION=1.2.3 to install a specific release.
set -eu

repo="dominnya/shakespeare"
version="${SHAKESPEARE_VERSION:-latest}"

case "$(uname -s)" in
  Linux) os=linux ;;
  Darwin) os=darwin ;;
  *) echo "shakespeare: unsupported system $(uname -s)" >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64 | amd64) arch=amd64 ;;
  aarch64 | arm64) arch=arm64 ;;
  *) echo "shakespeare: unsupported architecture $(uname -m)" >&2; exit 1 ;;
esac

if [ "$version" = latest ]; then
  base="https://github.com/$repo/releases/latest/download"
else
  base="https://github.com/$repo/releases/download/v${version#v}"
fi
asset="shakespeare_${os}_${arch}"

download() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$1" -o "$2"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$2" "$1"
  else
    echo "shakespeare: curl or wget is needed" >&2
    exit 1
  fi
}

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d ' ' -f 1
  else
    shasum -a 256 "$1" | cut -d ' ' -f 1
  fi
}

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

echo "Downloading the shakespeare command ($os/$arch)..."
download "$base/$asset" "$tmp/shakespeare"
download "$base/checksums.txt" "$tmp/checksums.txt"
expected="$(grep -E " \*?$asset\$" "$tmp/checksums.txt" | cut -d ' ' -f 1)"
if [ -z "$expected" ] || [ "$expected" != "$(sha256 "$tmp/shakespeare")" ]; then
  echo "shakespeare: checksum mismatch, the download is incomplete or altered" >&2
  exit 1
fi
chmod +x "$tmp/shakespeare"

# This script's stdin is the download, so prompts read from the terminal.
if [ -r /dev/tty ] && [ -w /dev/tty ]; then
  "$tmp/shakespeare" install "$@" </dev/tty
else
  "$tmp/shakespeare" install --yes "$@"
fi
