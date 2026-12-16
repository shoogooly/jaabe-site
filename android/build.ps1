# Run from PowerShell with JDK 17, Android SDK Platform 34 and Build Tools 34.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$tools = Join-Path $env:ANDROID_HOME 'build-tools/34.0.0'
$platform = Join-Path $env:ANDROID_HOME 'platforms/android-34/android.jar'
$key = '../.android-private/sales.jks'
if (!(Test-Path $key)) { throw 'Restore the original private signing key before building an update.' }
$build = New-Item -ItemType Directory -Path ("../.run-logs/build-" + [guid]::NewGuid())
$classes = New-Item -ItemType Directory -Path "$build/classes"
function Invoke-AndroidTool($tool, [string[]]$arguments) {
    & $tool @arguments
    if ($LASTEXITCODE -ne 0) { throw "$tool failed" }
}
Invoke-AndroidTool javac @('-encoding','UTF-8','-source','8','-target','8','-bootclasspath',$platform,'-d',"$classes",'SalesActivity.java','CaptureProvider.java','OrderSync.java')
Invoke-AndroidTool jar @('cf',"$build/classes.jar",'-C',"$classes",'.')
Invoke-AndroidTool "$tools/d8.bat" @('--lib',$platform,'--min-api','26','--output',"$build","$build/classes.jar")
Invoke-AndroidTool "$tools/aapt2.exe" @('compile','--dir','res','-o',"$build/resources.zip")
Invoke-AndroidTool "$tools/aapt2.exe" @('link','-A','../frontend/dist','-I',$platform,'--manifest','AndroidManifest.xml','-o',"$build/base.apk","$build/resources.zip")
Invoke-AndroidTool jar @('uf',"$build/base.apk",'-C',"$build",'classes.dex')
Invoke-AndroidTool "$tools/zipalign.exe" @('4',"$build/base.apk","$build/aligned.apk")
try {
    $env:SALES_STORE_PASSWORD = (Get-Content '../.android-private/password' -Raw).Trim()
    Invoke-AndroidTool "$tools/apksigner.bat" @('sign','--ks',$key,'--ks-key-alias','sales','--ks-pass','env:SALES_STORE_PASSWORD','--out',"$build/signed.apk","$build/aligned.apk")
    Invoke-AndroidTool "$tools/apksigner.bat" @('verify','--verbose',"$build/signed.apk")
    Copy-Item -LiteralPath "$build/signed.apk" -Destination 'haknegar-sales.apk'
} finally {
    $env:SALES_STORE_PASSWORD = $null
}
