#!/bin/sh
# vdocmd one-line installer for macOS and Linux (per user, no admin, no Node).
#   curl -fsSL https://github.com/justengel/vdocmd/releases/latest/download/install.sh | sh
# Downloads the latest vdocmd-unix.tar.gz from GitHub Releases into
# ~/.local/share/vdocmd and puts a "vdocmd" command in ~/.local/bin.
# Testing only: VDOCMD_RELEASE_BASE can be a folder, file:// or http(s):// URL that holds vdocmd-unix.tar.gz.
# VDOCMD_INSTALL_DIR and VDOCMD_BIN_DIR override the two folders.
set -eu

base=${VDOCMD_RELEASE_BASE:-https://github.com/justengel/vdocmd/releases/latest/download}
base=${base%/}
dest=${VDOCMD_INSTALL_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/vdocmd}
bindir=${VDOCMD_BIN_DIR:-$HOME/.local/bin}

die() { echo "vdocmd install: $*" >&2; exit 1; }
command -v tar >/dev/null 2>&1 || die 'tar is required'

work=$(mktemp -d "${TMPDIR:-/tmp}/vdocmd-install.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM

echo "Downloading vdocmd from $base ..."
case "$base" in
  http://*|https://*)
    if command -v curl >/dev/null 2>&1; then curl -fsSL "$base/vdocmd-unix.tar.gz" -o "$work/vdocmd-unix.tar.gz"
    elif command -v wget >/dev/null 2>&1; then wget -qO "$work/vdocmd-unix.tar.gz" "$base/vdocmd-unix.tar.gz"
    else die 'needs curl or wget'; fi ;;
  file://*) cp "${base#file://}/vdocmd-unix.tar.gz" "$work/vdocmd-unix.tar.gz" ;;
  *) cp "$base/vdocmd-unix.tar.gz" "$work/vdocmd-unix.tar.gz" ;;
esac

tar -xzf "$work/vdocmd-unix.tar.gz" -C "$work"
src="$work/vdocmd-unix"
[ -f "$src/vdocmd.sh" ] || src="$work"
[ -f "$src/vdocmd.sh" ] && [ -f "$src/vdocmd-viewer.html" ] || die 'the download is missing vdocmd.sh or vdocmd-viewer.html'

rm -rf "$dest"
mkdir -p "$dest" "$bindir"
cp "$src/vdocmd.sh" "$src/vdocmd-viewer.html" "$dest/"
[ -f "$src/README.txt" ] && cp "$src/README.txt" "$dest/"
chmod +x "$dest/vdocmd.sh"

# Wrapper, not a symlink: vdocmd.sh finds vdocmd-viewer.html next to itself.
cat > "$bindir/vdocmd" <<WRAP
#!/bin/sh
exec "$dest/vdocmd.sh" "\$@"
WRAP
chmod +x "$bindir/vdocmd"

echo "Installed to $dest"
case ":$PATH:" in
  *":$bindir:"*) echo 'Done. Run: vdocmd file.vdocmd' ;;
  *)
    echo "Done. $bindir is not on your PATH yet. Add this line to your shell profile (~/.zshrc or ~/.bashrc):"
    echo "  export PATH=\"$bindir:\$PATH\""
    echo "Or run files directly: $dest/vdocmd.sh file.vdocmd" ;;
esac
