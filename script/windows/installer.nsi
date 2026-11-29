; DM Board installer for Windows (NSIS 3).
; Installs for the current user only, so it never asks for administrator rights.
;   makensis -DVERSION=1.1.0 -DSTAGE=<folder to install> -DOUTFILE=<setup.exe> -DSRC=<this folder> installer.nsi
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
RequestExecutionLevel user

!define APP "DM Board"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\DMBoard"

Name "${APP}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
InstallDirRegKey HKCU "Software\${APP}" "InstallDir"
BrandingText "${APP} ${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "${APP} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "DM Board is free software under the GNU GPL version 3 or later. See the LICENSES folder."

!include "MUI2.nsh"
!define MUI_ICON "${SRC}\app.ico"
!define MUI_UNICON "${SRC}\app.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP}.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Start ${APP}"

!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; Removes the program files. A server that was just told to stop needs a moment to
; let go of them, so this is retried for up to ten seconds.
!macro DefineRemoveProgramFiles UN
Function ${UN}RemoveProgramFiles
  StrCpy $0 0
  again:
    RMDir /r "$INSTDIR\app"
    RMDir /r "$INSTDIR\runtime"
    RMDir /r "$INSTDIR\LICENSES"
    IfFileExists "$INSTDIR\runtime\node.exe" 0 done
    IntOp $0 $0 + 1
    IntCmp $0 40 done
    Sleep 250
    Goto again
  done:
FunctionEnd
!macroend
!insertmacro DefineRemoveProgramFiles ""
!insertmacro DefineRemoveProgramFiles "un."

Section "${APP}" SecApp
  SectionIn RO
  ; Stop a copy that is still running so its files can be replaced.
  IfFileExists "$INSTDIR\${APP}.exe" 0 +2
    ExecWait '"$INSTDIR\${APP}.exe" --quit'
  Call RemoveProgramFiles

  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${APP}.exe"

  WriteRegStr HKCU "Software\${APP}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${APP}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${APP}.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" ${SIZE_KB}
SectionEnd

Section "Desktop shortcut" SecDesktop
  CreateShortcut "$DESKTOP\${APP}.lnk" "$INSTDIR\${APP}.exe"
SectionEnd

; Removes the program only. Campaign data, uploads and logs stay in
; %LOCALAPPDATA%\DM Board so a reinstall picks up where you left off.
Section "Uninstall"
  IfFileExists "$INSTDIR\${APP}.exe" 0 +2
    ExecWait '"$INSTDIR\${APP}.exe" --quit'
  Call un.RemoveProgramFiles
  Delete "$INSTDIR\${APP}.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\${APP}.lnk"
  Delete "$DESKTOP\${APP}.lnk"
  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\${APP}"
SectionEnd
