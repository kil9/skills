# vi-pane.md 의 Windows Herdr 앱 판이 hc run 으로 띄우는 편집기 기동기. 사용법은 vi-pane.md 의 'Windows' 절.
#
#   pwsh -NoLogo [-NoExit] -File vi-pane-open.ps1 -Pipe '\\.\pipe\vi-pane-…' <file> [<file> ...]
#
# 파일은 이름 없이 위치 인자로 넘긴다 — `-Path a b` 로 주면 pwsh 가 b 를 못 묶어 기동 전에 죽는다(2026-11-30 실측).
#
# 앱이 터미널을 기본 200x120 으로 만든 뒤 실제 pane 크기를 늦게 보내므로, 크기가 바뀌거나 5초가 지날 때까지
# 기다린 뒤 nvim 을 띄운다(sh 판의 $WAIT 와 같다). 여러 파일이면 -o 로 나란히 연다.
param(
    [Parameter(Mandatory)][string]$Pipe,
    [Parameter(Mandatory, ValueFromRemainingArguments)][string[]]$Path
)

$i = 0
while (([Console]::WindowWidth -eq 200) -and ([Console]::WindowHeight -eq 120) -and ($i -lt 50)) {
    Start-Sleep -Milliseconds 100
    $i++
}
Start-Sleep -Milliseconds 300

$nvim = (Get-Command nvim.exe -ErrorAction SilentlyContinue).Source
if (-not $nvim) { $nvim = 'C:\Program Files\Neovim\bin\nvim.exe' }
$nvimArgs = @('--listen', $Pipe)
if ($Path.Count -gt 1) { $nvimArgs += '-o' }
& $nvim @nvimArgs @Path
