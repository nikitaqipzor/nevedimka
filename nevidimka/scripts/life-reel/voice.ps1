param([ValidateSet('Pavel','Irina')][string]$Voice='Irina',
      [ValidateRange(0.8,1.4)][double]$Rate=1.10,
      [ValidateRange(0.8,1.2)][double]$Pitch=1.0)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$tts = [Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]::new()
$tts.Voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -eq ('Microsoft ' + $Voice) } | Select-Object -First 1
$tts.Options.SpeakingRate = $Rate
if ($Pitch -ne 1.0) {$tts.Options.AudioPitch = $Pitch}
$tts.Options.IncludeWordBoundaryMetadata = $true
$op = $tts.SynthesizeTextToStreamAsync([IO.File]::ReadAllText("$pwd\story.txt"))
$method=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
$stream=$method.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]).Invoke($null,@($op)).GetAwaiter().GetResult()
$stream.TimedMetadataTracks[0].Cues | ForEach-Object {
  "$($_.StartPositionInInput) $([int]$_.StartTime.TotalMilliseconds)"
} | Set-Content times.txt -Encoding ASCII
$out=[IO.File]::Create("$pwd\speech.wav")
[IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream).CopyTo($out)
$out.Dispose()

$stream.Dispose()
$tts.Dispose()
