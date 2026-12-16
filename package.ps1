#Requires -Version 7
# Builds dist/twitch-chat-for-kick-<version>.zip for upload to the Edge Add-ons and Chrome Web Store.
# The same zip works for both stores.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$version = (Get-Content manifest.json -Raw | ConvertFrom-Json).version
$out = Join-Path 'dist' "twitch-chat-for-kick-$version.zip"
New-Item -ItemType Directory -Force dist | Out-Null
if (Test-Path $out) { Remove-Item $out }

# The stores assign their own extension ID and reject a manifest "key" (it only pins the ID of
# unpacked copies, so the Twitch sign-in redirect stays the same), so leave it out of the zip.
$stage = Join-Path ([IO.Path]::GetTempPath()) "ktc-build-$([guid]::NewGuid())"
New-Item -ItemType Directory $stage | Out-Null
try {
  Copy-Item -Recurse src, popup, icons, LICENSE $stage
  $manifest = Get-Content manifest.json -Raw | ConvertFrom-Json
  $manifest.PSObject.Properties.Remove('key')
  $manifest | ConvertTo-Json -Depth 20 | Set-Content (Join-Path $stage 'manifest.json') -Encoding utf8NoBOM
  Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $out
} finally {
  Remove-Item -Recurse -Force $stage
}
Write-Host "Created $out"
