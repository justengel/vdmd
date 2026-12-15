<#
  uninstall.ps1 - undo install.cmd for this user. Called by uninstall.cmd.
  Removes the .vdmd association only if it still points at vdmd, restores a
  previous association if there was one, deletes the shim, and removes this
  folder from the user PATH if install.cmd -AddToPath added it.
  The folder itself and your .vdmd files are left alone.
#>
param([string]$ClassesRoot = 'Software\Classes')
$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Manifest = Join-Path $Here 'install-manifest.json'
$ProgId = 'vdmd.Document'
$m = $null
if (Test-Path -LiteralPath $Manifest) { try { $m = Get-Content -LiteralPath $Manifest -Raw | ConvertFrom-Json } catch {} }

$classes = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($ClassesRoot, $true)
$ext = $classes.OpenSubKey('.vdmd', $true)
if ($ext) {
  $cur = $ext.GetValue('', $null)
  if ($cur -eq $ProgId) {
    if ($m -and $m.previous) { $ext.SetValue('', [string]$m.previous) } else { try { $ext.DeleteValue('', $false) } catch {} }
  }
  $owp = $ext.OpenSubKey('OpenWithProgids', $true)
  if ($owp) { try { $owp.DeleteValue($ProgId, $false) } catch {}; $owp.Close() }
  $ext.Close()
}
try { $classes.DeleteSubKeyTree($ProgId, $false) } catch {}
$classes.Close()

if ($m -and $m.pathAdded) {
  $envKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
  $kind = [Microsoft.Win32.RegistryValueKind]::ExpandString
  try { $kind = $envKey.GetValueKind('Path') } catch {}
  $userPath = [string]$envKey.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
  $norm = $Here.TrimEnd('\')
  $parts = @($userPath -split ';' | Where-Object { $_ -ne '' -and [Environment]::ExpandEnvironmentVariables($_).TrimEnd('\') -ine $norm })
  $envKey.SetValue('Path', ($parts -join ';'), $kind)
  $envKey.Close()
  Write-Host "Removed $Here from your user PATH."
}
foreach ($f in 'vdmd-open.vbs', 'install-manifest.json') { $p = Join-Path $Here $f; if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force } }

try {
  Add-Type -Namespace Vdmd -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern void SHChangeNotify(int e, uint f, IntPtr a, IntPtr b);'
  [Vdmd.Shell]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
} catch {}
Write-Host 'Done: the .vdmd association for this user is removed.'
if ($m -and $m.previous) { Write-Host "Restored '$($m.previous)'." }
