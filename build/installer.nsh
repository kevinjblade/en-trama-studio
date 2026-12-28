; Versions before 1.5 left a copy of their installer (116 MB) here for an updater the app does not have.
!macro customInstall
  Delete "$LOCALAPPDATA\en-trama-studio-updater\installer.exe"
  RMDir "$LOCALAPPDATA\en-trama-studio-updater"
!macroend
