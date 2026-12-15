#!/bin/sh
# vdmd one-line installer for macOS and Linux (per user, no admin, no Node).
#   curl -fsSL https://github.com/justengel/vdmd/releases/latest/download/install.sh | sh
# Downloads the latest vdmd-unix.tar.gz from GitHub Releases into
# ~/.local/share/vdmd and puts a "vdmd" command in ~/.local/bin.
# Testing only: VDMD_RELEASE_BASE can be a folder, file:// or http(s):// URL that holds vdmd-unix.tar.gz.
# VDMD_INSTALL_DIR and VDMD_BIN_DIR override the two folders.
set -eu

base=${VDMD_RELEASE_BASE:-https://github.com/justengel/vdmd/releases/latest/download}
base=${base%/}
dest=${VDMD_INSTALL_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/vdmd}
bindir=${VDMD_BIN_DIR:-$HOME/.local/bin}

die() { echo "vdmd install: $*" >&2; exit 1; }
command -v tar >/dev/null 2>&1 || die 'tar is required'

work=$(mktemp -d "${TMPDIR:-/tmp}/vdmd-install.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM

echo "Downloading vdmd from $base ..."
case "$base" in
  http://*|https://*)
    if command -v curl >/dev/null 2>&1; then curl -fsSL "$base/vdmd-unix.tar.gz" -o "$work/vdmd-unix.tar.gz"
    elif command -v wget >/dev/null 2>&1; then wget -qO "$work/vdmd-unix.tar.gz" "$base/vdmd-unix.tar.gz"
    else die 'needs curl or wget'; fi ;;
  file://*) cp "${base#file://}/vdmd-unix.tar.gz" "$work/vdmd-unix.tar.gz" ;;
  *) cp "$base/vdmd-unix.tar.gz" "$work/vdmd-unix.tar.gz" ;;
esac

tar -xzf "$work/vdmd-unix.tar.gz" -C "$work"
src="$work/vdmd-unix"
[ -f "$src/vdmd.sh" ] || src="$work"
[ -f "$src/vdmd.sh" ] && [ -f "$src/vdmd-viewer.html" ] || die 'the download is missing vdmd.sh or vdmd-viewer.html'

rm -rf "$dest"
mkdir -p "$dest" "$bindir"
cp "$src/vdmd.sh" "$src/vdmd-viewer.html" "$dest/"
[ -f "$src/README.txt" ] && cp "$src/README.txt" "$dest/"
chmod +x "$dest/vdmd.sh"

# Wrapper, not a symlink: vdmd.sh finds vdmd-viewer.html next to itself.
cat > "$bindir/vdmd" <<WRAP
#!/bin/sh
exec "$dest/vdmd.sh" "\$@"
WRAP
chmod +x "$bindir/vdmd"

echo "Installed to $dest"
case ":$PATH:" in
  *":$bindir:"*) echo 'Done. Run: vdmd file.vdmd' ;;
  *)
    echo "Done. $bindir is not on your PATH yet. Add this line to your shell profile (~/.zshrc or ~/.bashrc):"
    echo "  export PATH=\"$bindir:\$PATH\""
    echo "Or run files directly: $dest/vdmd.sh file.vdmd" ;;
esac
