$filePath = Join-Path $PSScriptRoot "miniprogram\pages\coach\index\index.js"
$bytes = [System.IO.File]::ReadAllBytes($filePath)
$text = [System.Text.Encoding]::UTF8.GetString($bytes)
$lines = $text -split [Environment]::NewLine

Write-Host "Total lines: $($lines.Length)"

$fixedCount = 0

for ($i = 0; $i -lt $lines.Length; $i++) {
    $line = $lines[$i]
    $origLine = $line
    
    $charArray = $line.ToCharArray()
    $inString = $false
    $stringChar = [char]0
    
    for ($j = 0; $j -lt $charArray.Length; $j++) {
        $c = $charArray[$j]
        
        if (-not $inString) {
            if ($c -eq [char]0x0022 -or $c -eq [char]0x201C) {
                $inString = $true
                $stringChar = $c
            }
        } else {
            if ($c -eq [char]0x005C -and $j + 1 -lt $charArray.Length) {
                $j++
                continue
            }
            if ($c -eq $stringChar) {
                $inString = $false
            }
            if ($c -eq [char]0xFF1F -or $c -eq [char]0x003F) {
                if ($j + 1 -lt $charArray.Length) {
                    $nextChar = $charArray[$j + 1]
                    if ($inString -and ($nextChar -eq [char]0x002C -or $nextChar -eq [char]0x003A -or $nextChar -eq [char]0x007D -or $nextChar -eq [char]0x005D)) {
                        $charArray[$j] = [char]0x0022
                        $inString = $false
                        $fixedCount++
                        Write-Host "  Line $($i+1): Fixed broken quote at position $($j+1)"
                    }
                }
            }
        }
    }
    
    $newLine = -join $charArray
    if ($newLine -ne $origLine) {
        $lines[$i] = $newLine
    }
}

Write-Host "Fixed $fixedCount broken quotes"

$newText = $lines -join [Environment]::NewLine
$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($filePath, $newText, $utf8NoBom)
Write-Host "File saved successfully"
