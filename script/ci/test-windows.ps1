# Runs on real Windows (GitHub Actions): installs DM Board silently, starts it the way
# a double-click does, upgrades over a running copy, and uninstalls.
#   script/ci/test-windows.ps1 -Setup <DM-Board-x.y.z-Windows-x64-Setup.exe>
param([Parameter(Mandatory = $true)][string]$Setup)
$ErrorActionPreference = "Continue"
$dir  = Join-Path $env:LOCALAPPDATA "Programs\DM Board"
$exe  = Join-Path $dir "DM Board.exe"
$data = Join-Path $env:LOCALAPPDATA "DM Board"
$log  = Join-Path $data "logs\server.log"
$ev   = Join-Path (Get-Location) "evidence"; New-Item -ItemType Directory -Force $ev | Out-Null
$script:pass = 0; $script:fail = 0
function Check([string]$name, [scriptblock]$test) {
  $ok = $false
  try { $ok = [bool](& $test) } catch { Write-Host "        $($_.Exception.Message)" }
  if ($ok) { $script:pass++; Write-Host "  ok    $name" } else { $script:fail++; Write-Host "  FAIL  $name" }
}
function Health { try { Invoke-RestMethod -Uri "http://127.0.0.1:8420/api/health" -TimeoutSec 2 } catch { $null } }
function Servers { @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like "*dist\index.cjs*" }).Count }
# Starts a program and waits; a hung message box must not stall the job.
function Run([string]$file, [string[]]$arguments, [int]$seconds = 180) {
  $p = if ($arguments) { Start-Process -FilePath $file -ArgumentList $arguments -PassThru } else { Start-Process -FilePath $file -PassThru }
  if (-not $p.WaitForExit($seconds * 1000)) { Write-Host "        timed out: $file $arguments"; try { $p.Kill() } catch {}; return 999 }
  return $p.ExitCode
}
# A double-click. The program stays in the notification area for as long as the server
# runs, so this waits for the server to answer, not for the program to end.
function Launch([int]$seconds = 120) {
  Start-Process -FilePath $exe | Out-Null
  for ($i = 0; $i -lt $seconds -and -not (Health); $i++) { Start-Sleep 1 }
  [bool](Health)
}
function Tray { @(Get-Process "DM Board" -ErrorAction SilentlyContinue).Count }
function TrayGone([int]$seconds = 30) {
  for ($i = 0; $i -lt $seconds * 2 -and (Tray) -gt 0; $i++) { Start-Sleep -Milliseconds 500 }
  (Tray) -eq 0
}
# What "Quit DM Board" in the icon's menu does: the same code runs when its window is closed.
Add-Type -Namespace DMBoard -Name Win -MemberDefinition @"
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string cls, string title);
[DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr w, uint msg, IntPtr wp, IntPtr lp);
"@
# The title is given: PowerShell would pass $null as an empty string, which matches no window.
function QuitFromIcon {
  $w = [DMBoard.Win]::FindWindowW("DMBoardTray", "DM Board")
  if ($w -eq [IntPtr]::Zero) { return $false }
  [DMBoard.Win]::PostMessageW($w, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)
}

$os = Get-CimInstance Win32_OperatingSystem
Write-Host "machine: $($os.Caption) $($os.Version), $env:PROCESSOR_ARCHITECTURE"
Write-Host "$((Get-FileHash $Setup -Algorithm SHA256).Hash.ToLower())  $(Split-Path $Setup -Leaf)"

Write-Host "install"
Check "installer runs silently without administrator rights" { (Run $Setup @("/S") 300) -eq 0 }
foreach ($f in "DM Board.exe", "Uninstall.exe", "runtime\node.exe", "runtime\better_sqlite3.node", "app\launcher.cjs", "app\dist\index.cjs", "app\dist\public\index.html", "LICENSES\node.txt") {
  Check "installed $f" { Test-Path (Join-Path $dir $f) }
}
Check "Start Menu shortcut" { Test-Path (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\DM Board.lnk") }
Check "Desktop shortcut" { Test-Path (Join-Path ([Environment]::GetFolderPath("Desktop")) "DM Board.lnk") }
$reg = Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\DMBoard" -ErrorAction SilentlyContinue
Write-Host "    Apps list entry: $($reg.DisplayName) $($reg.DisplayVersion)"
Check "listed under installed apps$(if ($env:VERSION) { " as $env:VERSION" })" { $reg.DisplayName -eq "DM Board" -and (-not $env:VERSION -or $reg.DisplayVersion -eq $env:VERSION) }
$vi = (Get-Item $exe).VersionInfo
Check "program carries its name and version ($($vi.ProductName) $($vi.ProductVersion))" { $vi.ProductName -eq "DM Board" }

Write-Host "first launch"
Check "the program starts the server" { Launch }
Check "it stays in the notification area while the server runs" { (Tray) -eq 1 }
$h = Health; Write-Host "    $($h | ConvertTo-Json -Compress)"
Check "server answers on 127.0.0.1:8420" { $h.app -eq "dm-board" }
Check "it is the packaged build" { $h.packaged -eq $true -and (-not $env:VERSION -or $h.version -eq $env:VERSION) }
Check "data folder is in LOCALAPPDATA" { (Test-Path (Join-Path $data "data.db")) -and $h.dataDir -eq $data }
Check "dashboard page served" { (Invoke-WebRequest -Uri "http://127.0.0.1:8420/" -UseBasicParsing).Content -match '<div id="root"' }
Check "database answers (search)" { (Invoke-WebRequest -Uri "http://127.0.0.1:8420/api/compendium/suggest?q=gob" -UseBasicParsing).StatusCode -eq 200 }
Check "a bundled sound is served" { (Invoke-WebRequest -Uri "http://127.0.0.1:8420/packs/folk-horror/bell.mp3" -UseBasicParsing).StatusCode -eq 200 }
Check "foreign Host header refused" { (curl.exe -s -o NUL -w "%{http_code}" -H "Host: evil.example" http://127.0.0.1:8420/api/health) -eq "403" }
# Two copies of the bundled Node.js: the server, and the launcher that waits for it behind the icon.
Check "exactly one server process, running the bundled Node.js" { (Servers) -eq 1 -and @(Get-Process node | Where-Object { $_.Path -eq (Join-Path $dir "runtime\node.exe") }).Count -eq 2 }
Check "no console window left open" { @(Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }).Count -eq 0 }
Get-Content $log | Select-String "\[launcher\]" | ForEach-Object { Write-Host "    $_" }
Check "launcher opened a browser" { [bool](Select-String -Path $log -Pattern "\[launcher\] opened http://127.0.0.1:8420/" -Quiet) }
Start-Sleep 5
Write-Host "    browsers running: $((Get-Process firefox, chrome, msedge -ErrorAction SilentlyContinue | Select-Object -ExpandProperty ProcessName -Unique) -join ', ')"

Write-Host "second launch"
Check "a second start returns" { (Run $exe $null 60) -eq 0 }
Check "still exactly one server and one icon" { (Servers) -eq 1 -and (Tray) -eq 1 }
Check "it asked the browser for the dashboard again" { @(Select-String -Path $log -Pattern "\[launcher\] opened http://127.0.0.1:8420/").Count -ge 2 }

Write-Host "quit"
Check "--quit returns" { (Run $exe @("--quit") 60) -eq 0 }
Check "server stopped and the icon gone" { (Servers) -eq 0 -and -not (Health) -and (Tray) -eq 0 }

Write-Host "quit from the icon in the notification area"
Check "starts again" { Launch }
Check "the icon's window is there" { [DMBoard.Win]::FindWindowW("DMBoardTray", "DM Board") -ne [IntPtr]::Zero }
Check "quit is accepted" { QuitFromIcon }
Check "the program ends" { TrayGone }
Check "and the server with it" { (Servers) -eq 0 -and -not (Health) }

Write-Host "the server stops by itself (Quit in Settings)"
Check "starts again" { Launch }
Check "quit request accepted" { (curl.exe -s -o NUL -w "%{http_code}" -X POST http://127.0.0.1:8420/api/quit) -eq "200" }
Check "the icon goes away with the server" { (TrayGone) -and (Servers) -eq 0 }

Write-Host "this PC as the server for other devices"
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } | Select-Object -First 1).IPAddress
Write-Host "    network address: $ip"
Set-Content -Path (Join-Path $data "config.env") -Value "DMBOARD_HOST=0.0.0.0", "DMBOARD_BROWSER=none" -Encoding ascii
Check "starts with DMBOARD_HOST=0.0.0.0" { Launch }
$codeLine = Select-String -Path $log -Pattern "access code for other devices: (....-....)" | Select-Object -Last 1
Check "the log gives the access code" { [bool]$codeLine }
if ($ip -and $codeLine) {
  $code = $codeLine.Matches[0].Groups[1].Value
  $jar = Join-Path $env:TEMP "dmboard-jar.txt"
  $body = Join-Path $env:TEMP "dmboard-login.json"
  Set-Content -Path $body -Value "{`"code`":`"$code`"}" -Encoding ascii -NoNewline
  Check "HTTPS answers on the network address" { (curl.exe -ks --max-time 5 "https://${ip}:8420/api/health") -match "dm-board" }
  Check "a request from the network address needs the access code" { (curl.exe -ks -o NUL -w "%{http_code}" --max-time 5 "https://${ip}:8420/api/party") -eq "401" }
  Check "the access code signs that address in" {
    $r = curl.exe -ks -c $jar -H "Content-Type: application/json" --data-binary "@$body" "https://${ip}:8420/api/access/login"
    ($r -match "ok") -and ((curl.exe -ks -b $jar -o NUL -w "%{http_code}" "https://${ip}:8420/api/party") -eq "200")
  }
  Remove-Item $jar, $body -ErrorAction SilentlyContinue
}
Check "--quit returns" { (Run $exe @("--quit") 60) -eq 0 }
Check "server stopped" { (Servers) -eq 0 -and (Tray) -eq 0 }
Remove-Item (Join-Path $data "config.env")

Write-Host "this PC as a client only"
Set-Content -Path (Join-Path $data "config.env") -Value "DMBOARD_SERVER=https://192.0.2.10:8420", "DMBOARD_BROWSER=none" -Encoding ascii
Check "launcher returns without starting a server" { (Run $exe $null 60) -eq 0 -and (Servers) -eq 0 }
Check "the log names the other machine" { [bool](Select-String -Path $log -Pattern "client only: using the DM Board at https://192.0.2.10:8420" -Quiet) }
Remove-Item (Join-Path $data "config.env")

Write-Host "full server check with the shipped runtime (same machine and separate machines)"
& (Join-Path $dir "runtime\node.exe") script\desktop\server-check.mjs --entry (Join-Path $dir "app\dist\index.cjs") --binding (Join-Path $dir "runtime\better_sqlite3.node")
$checkExit = $LASTEXITCODE
Check "server check passed" { $checkExit -eq 0 }

Write-Host "Let's Encrypt option with the shipped runtime, against the Pebble test server"
& (Join-Path $dir "runtime\node.exe") script\desktop\acme-check.mjs --entry (Join-Path $dir "app\dist\index.cjs") --binding (Join-Path $dir "runtime\better_sqlite3.node")
$acmeExit = $LASTEXITCODE
Check "certificate check passed" { $acmeExit -eq 0 }

Write-Host "upgrade over a running copy"
Check "app starts again" { Launch }
Check "installer replaces it while it runs" { (Run $Setup @("/S") 300) -eq 0 }
Check "the old server and its icon were stopped first" { (Servers) -eq 0 -and (Tray) -eq 0 }
Check "program is intact and starts with the same data" { (Launch) -and (Health).app -eq "dm-board" -and (Test-Path (Join-Path $data "data.db")) }

Write-Host "uninstall"
Run (Join-Path $dir "Uninstall.exe") @("/S") 120 | Out-Null
for ($i = 0; $i -lt 60 -and (Test-Path $dir); $i++) { Start-Sleep 1 }
Check "running server and its icon stopped by the uninstaller" { (Servers) -eq 0 -and (Tray) -eq 0 }
Check "program folder removed" { -not (Test-Path $dir) }
if (Test-Path $dir) {
  Write-Host "    left behind:"; Get-ChildItem -Recurse -Force $dir | ForEach-Object { Write-Host "      $($_.FullName)" }
  Get-CimInstance Win32_Process | Where-Object { $_.Name -match "node|firefox|chrome|DM Board" } | ForEach-Object { Write-Host "      running: $($_.Name) $($_.ProcessId)" }
}
Check "shortcuts removed" { -not (Test-Path (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\DM Board.lnk")) -and -not (Test-Path (Join-Path ([Environment]::GetFolderPath("Desktop")) "DM Board.lnk")) }
Check "apps list entry removed" { -not (Test-Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\DMBoard") }
Check "campaign data kept" { Test-Path (Join-Path $data "data.db") }

if (Test-Path $log) { Copy-Item $log (Join-Path $ev "server.log") }
Write-Host ""
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail -gt 0) {
  Write-Host "--- server.log ---"; if (Test-Path $log) { Get-Content $log -Tail 40 }
  $err = Join-Path $data "logs\last-error.txt"; if (Test-Path $err) { Write-Host "--- last-error.txt ---"; Get-Content $err }
  exit 1
}
