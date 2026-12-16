# vdocmd one-line installer for Windows (per user, no admin, no Node).
#   irm https://github.com/justengel/vdocmd/releases/latest/download/install.ps1 | iex
# Downloads the latest vdocmd-windows.zip from GitHub Releases into
# %LOCALAPPDATA%\vdocmd and runs its install.cmd --path, which associates .vdocmd
# with the viewer and adds the folder to your user PATH.
# Testing only: set $env:VDOCMD_RELEASE_BASE to a folder or URL that holds vdocmd-windows.zip,
# and $env:VDOCMD_INSTALL_DIR to install somewhere other than %LOCALAPPDATA%\vdocmd.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$base = $env:VDOCMD_RELEASE_BASE
if (-not $base) { $base = 'https://github.com/justengel/vdocmd/releases/latest/download' }
$base = $base.TrimEnd('/', '\')
$dest = $env:VDOCMD_INSTALL_DIR
if (-not $dest) { $dest = Join-Path $env:LOCALAPPDATA 'vdocmd' }

$work = Join-Path ([IO.Path]::GetTempPath()) ('vdocmd-install-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $work | Out-Null
$zip = Join-Path $work 'vdocmd-windows.zip'
try {
  Write-Host "Downloading vdocmd from $base ..."
  if ($base -match '^https?://' -or $base -match '^file:') {
    Invoke-WebRequest -UseBasicParsing -Uri ($base + '/vdocmd-windows.zip') -OutFile $zip
  } else {
    Copy-Item -LiteralPath (Join-Path $base 'vdocmd-windows.zip') -Destination $zip
  }

  $stage = Join-Path $work 'unpacked'
  Expand-Archive -LiteralPath $zip -DestinationPath $stage -Force
  $src = Join-Path $stage 'vdocmd-windows'
  if (-not (Test-Path -LiteralPath (Join-Path $src 'install.cmd'))) { $src = $stage }
  foreach ($f in 'install.cmd', 'vdocmd.ps1', 'vdocmd-viewer.html') {
    if (-not (Test-Path -LiteralPath (Join-Path $src $f))) { throw "The download is missing $f." }
  }

  # Replace an older copy. If it was installed, undo its association first so a
  # previous non-vdocmd association recorded by it is not lost.
  if (Test-Path -LiteralPath $dest) {
    $oldUninstall = Join-Path $dest 'uninstall.cmd'
    if ((Test-Path -LiteralPath (Join-Path $dest 'install-manifest.json')) -and (Test-Path -LiteralPath $oldUninstall)) {
      & cmd.exe /c ('"' + $oldUninstall + '"') | Out-Null
    }
    Remove-Item -LiteralPath $dest -Recurse -Force
  }
  New-Item -ItemType Directory -Path $dest -Force | Out-Null
  Get-ChildItem -LiteralPath $src -Force | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $dest -Recurse -Force }
} finally {
  Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "Installed to $dest"
& cmd.exe /c ('"' + (Join-Path $dest 'install.cmd') + '" --path')
if ($LASTEXITCODE -ne 0) { throw "install.cmd failed with exit code $LASTEXITCODE" }
Write-Host ''
Write-Host 'Done. Double-click any .vdocmd file, or open a new terminal and run: vdocmd file.vdocmd'
