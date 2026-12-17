# Regenerates the spoken test lines with the voices built into Windows.
Add-Type -AssemblyName System.Speech
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, 'Sixteen', 'Mono')
$lines = @(
  @('hello', 'Zira', 'Hello. I have looked at all of your results this morning.'),
  @('dose', 'Zira', 'Take half a tablet of paracetamol twice a day, after food, for five days.'),
  @('warning', 'Zira', 'Stop and call me if you feel dizzy.'),
  @('visit', 'Zira', 'Please come back in two weeks.'),
  @('insulin', 'Zira', 'Take two capsules of amoxicillin three times a day for seven days.'),
  @('alcohol', 'Zira', 'Do not drink alcohol with this medicine.'),
  @('right', 'David', 'Half a tablet, two times a day, after food, for five days.'),
  @('wrong', 'David', 'One tablet, two times a day, after food, for five days.')
)
foreach ($l in $lines) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SelectVoice("Microsoft $($l[1]) Desktop"); $s.Rate = -1
  $s.SetOutputToWaveFile("$PSScriptRoot\$($l[0]).wav", $fmt); $s.Speak($l[2]); $s.Dispose()
}
