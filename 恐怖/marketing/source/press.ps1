# Windows / PowerShell 7. Local CPU illustration only. Nothing is installed.
param([switch]$Proof,[switch]$TypeCheck,[switch]$Verify)
if($Verify -and ($Proof -or $TypeCheck)){throw "Use -Verify on its own."}
$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath $PSScriptRoot).Parent.FullName
$repo=(Get-Item -LiteralPath $root).Parent.FullName
if(!(Test-Path -LiteralPath (Join-Path $root '.gdignore'))){throw 'Missing engine exclusion.'}
$font=Join-Path $repo 'assets/core/NotoSansCJKsc-Regular.otf'
if((Get-FileHash -Algorithm SHA256 -LiteralPath $font).Hash -ne '2C76254F6FC379FDDFCE0A7E84FB5385BB135D3E399294F6EEB6680D0365B74B'){throw 'Noto CJK source mismatch.'}
Add-Type -AssemblyName System.Drawing,PresentationCore,WindowsBase,PresentationFramework
$refs=Get-ChildItem "$PSHOME/ref" -Filter *.dll | Where-Object { $_.Name -notin @('WindowsBase.dll','System.Drawing.Common.dll') } | ForEach-Object {$_.FullName}
foreach($name in 'System.Drawing.Common','PresentationCore','WindowsBase','System.Private.Windows.Core','System.Windows.Extensions','PresentationFramework','System.Windows.Primitives','System.Windows.Forms.Primitives','System.Private.Windows.GdiPlus'){
    $refs+=[Reflection.Assembly]::Load($name).Location
}
if(!('NorthDike.Press' -as [type])) {
    $source=('Core','Driver','Layout','Port','Sky','Tide','Type' | ForEach-Object {[IO.File]::ReadAllText((Join-Path $PSScriptRoot "$_.cs"))}) -join [Environment]::NewLine
    Add-Type -Language CSharp -TypeDefinition $source -ReferencedAssemblies $refs
}
[NorthDike.Press]::Render($root,$font,[bool]$Proof,[bool]$TypeCheck,[bool]$Verify)
