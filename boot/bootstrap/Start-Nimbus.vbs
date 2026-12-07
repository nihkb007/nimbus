' Nimbus boot image start, launched by winpeshl.ini instead of cmd.exe and startnet.cmd:
' no console window is ever shown, and no shell is left open on the device.
' The splash goes up first, so nothing else is ever seen: wpeinit (devices and network) then runs hidden behind it
' (Nick, 2026-10-12: started from winpeshl.ini, its console flashed on screen before the splash). Then the bootstrap
' runs and is waited for (if it ever ends, WinPE restarts).
Option Explicit
Dim sh
Set sh = CreateObject("WScript.Shell")
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File X:\Nimbus\Splash\Show-NimbusSplash.ps1 -StateFile X:\Nimbus\splash.json", 0, False
sh.Run "wpeinit.exe", 0, True
' High performance power plan: faster downloads and image apply.
sh.Run "powercfg.exe /s 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c", 0, True
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File X:\Nimbus\Start-Nimbus.ps1", 0, True
