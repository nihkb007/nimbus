# Lab only: a standard local user (not an administrator) the test machine signs in with to photograph the desktop, so the wallpaper
# set by the task sequence is proven on screen. Nothing on a real device: it stops unless the run says LabVirtual and the serial is a
# lab serial. The password is made from the job number, so it never has to be written down or sent anywhere.
$serial = [string](Get-CimInstance Win32_BIOS).SerialNumber
if ($env:NIMBUS_LabVirtual -ne 'true' -or $serial -notlike 'NIMTEST*' -or -not $env:NIMBUS_JobNumber) {
    Write-Output "Not a lab VM ($serial); nothing done"
    exit 0
}
$password = ConvertTo-SecureString ('Lab-' + $env:NIMBUS_JobNumber + '-View') -AsPlainText -Force
if (Get-LocalUser -Name 'NimbusLabView' -ErrorAction SilentlyContinue) { Set-LocalUser -Name 'NimbusLabView' -Password $password }
else { New-LocalUser -Name 'NimbusLabView' -Password $password -PasswordNeverExpires -Description 'Lab only: desktop proof' | Out-Null }
Add-LocalGroupMember -SID 'S-1-5-32-545' -Member 'NimbusLabView' -ErrorAction SilentlyContinue
Write-Output 'Created NimbusLabView (a standard user) for the lab desktop proof'
exit 0
