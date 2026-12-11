!macro NSIS_HOOK_POSTINSTALL
  ; Register materio:// URL protocol association (HKCU always works without elevation)
  WriteRegStr HKCU "Software\Classes\materio" "" "URL:Materio Protocol"
  WriteRegStr HKCU "Software\Classes\materio" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\materio\DefaultIcon" "" "$INSTDIR\Materio.exe,0"
  WriteRegStr HKCU "Software\Classes\materio\shell" "" "open"
  WriteRegStr HKCU "Software\Classes\materio\shell\open\command" "" '"$INSTDIR\Materio.exe" "%1"'
  WriteRegStr HKCR "materio" "" "URL:Materio Protocol"
  WriteRegStr HKCR "materio" "URL Protocol" ""
  WriteRegStr HKCR "materio\shell" "" "open"
  WriteRegStr HKCR "materio\shell\open\command" "" '"$INSTDIR\Materio.exe" "%1"'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Unregister materio:// URL protocol
  DeleteRegKey HKCU "Software\Classes\materio"
  DeleteRegKey HKCR "materio"
!macroend
