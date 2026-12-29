# Run locally after reading BACKEND-SETUP.md. Not part of the static site.
[CmdletBinding()]
param([switch]$CheckOnly)
$ErrorActionPreference = "Stop"
$projectRef = "rdpixosnvhxsbhrczmna"
$folder = Join-Path $HOME ".lifeline-setup"
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    $migration = "supabase/migrations/202612270001_availability.sql"
    foreach ($file in @("tools/prepare-push.mjs","supabase/push-hook.sql","supabase/functions/push-inbox/index.ts",$migration)) {
        if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing file $file" }
    }
    if (!(Select-String -LiteralPath "supabase-config.js" -SimpleMatch "$projectRef.supabase.co" -Quiet)) {
        throw "The Supabase project does not match the setup script."
    }
    Get-Command node,npx.cmd -ErrorAction Stop | Out-Null
    node --check tools/prepare-push.mjs
    if ($LASTEXITCODE -ne 0) { throw "Check your Node.js installation." }
    if ($CheckOnly) {
        Write-Output "Prerequisites checked. No keys generated or Supabase changes made."
        return
    }
    Write-Output "This will set push secrets and deploy push-inbox for $projectRef."
    Write-Output "If you have existing push keys or a webhook, stop and review BACKEND-SETUP.md first."
    if ((Read-Host "Type SETUP to continue") -cne "SETUP") { return }
    npx.cmd supabase login
    if ($LASTEXITCODE -ne 0) { throw "Supabase login did not finish." }
    node tools/prepare-push.mjs
    if ($LASTEXITCODE -ne 0) { throw "Could not prepare the private files." }
    $envFile = Join-Path $folder "push.env"
    npx.cmd supabase secrets set --env-file $envFile --project-ref $projectRef
    if ($LASTEXITCODE -ne 0) { throw "Could not set the project secrets." }
    npx.cmd supabase functions deploy push-inbox --project-ref $projectRef --no-verify-jwt
    if ($LASTEXITCODE -ne 0) { throw "Could not deploy the push function." }
    $privateSql = Join-Path $folder "activate.private.sql"
    $availability = Get-Content -LiteralPath $migration -Raw -Encoding UTF8
    $hook = Get-Content -LiteralPath (Join-Path $folder "push-hook.private.sql") -Raw -Encoding UTF8
    Set-Content -LiteralPath $privateSql -Value @($availability,$hook) -Encoding UTF8
    Write-Output "Finish in https://supabase.com/dashboard/project/$projectRef/sql/new"
    Write-Output "Run the contents of $privateSql there. Keep the file private."
    Write-Output "Follow BACKEND-SETUP.md sections 2 and 4 for authentication and verification."
} finally {
    Pop-Location
}
