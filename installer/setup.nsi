; Quadra Setup: copies the app to one folder and adds Start menu shortcuts.
; It writes nothing to the registry, so it is not listed in Installed apps and
; has its own uninstaller. Built by scripts/release.mjs, which passes VERSION,
; APP and OUTPUT.

Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
RequestExecutionLevel user

!include "MUI2.nsh"
!include "LogicLib.nsh"

Name "Quadra"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Quadra"
BrandingText "Quadra ${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Quadra"
VIAddVersionKey "FileDescription" "Quadra Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Free for personal use"

!define UNINSTALLER "Uninstall Quadra.exe"
!define MENU "$SMPROGRAMS\Quadra"
; Present when setup made the desktop shortcut, so uninstalling leaves any other alone
!define DESKTOP_MARK "$INSTDIR\desktop-shortcut"

!define MUI_ICON "..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\src-tauri\icons\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEFINISHPAGE_BITMAP "sidebar.bmp"
; The default dialog font shows a backslash as a yen sign on some PCs
SetFont "Segoe UI" 9

!define MUI_DIRECTORYPAGE_TEXT_TOP "Quadra keeps everything in one folder: the app, your projects and any packs you add. Pick a new or empty folder."
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Quadra.exe"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Create a desktop shortcut"
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION DesktopShortcut
!insertmacro MUI_PAGE_FINISH

!define MUI_UNCONFIRMPAGE_TEXT_TOP "This removes Quadra, its settings and its packs. Your extensions are kept, and your projects unless you choose otherwise. Packs you moved to another folder are not removed."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

; Deletes a folder with everything in it. Windows' rmdir removes a link without
; following it, where RMDir /r would delete what the link points to. The path
; goes through a variable so cmd never reads the characters in it, and \\?\
; allows very long ones.
!macro RemoveTree PATH
  System::Call 'kernel32::SetEnvironmentVariable(t "QUADRA_REMOVE", t "${PATH}")'
  nsExec::Exec '"$SYSDIR\cmd.exe" /d /v:on /c rmdir /s /q "\\?\!QUADRA_REMOVE!"'
  Pop $0
!macroend

; A running exe cannot be opened for writing
!macro CloseQuadraFirst
  ${If} ${FileExists} "$INSTDIR\Quadra.exe"
    retry:
    ClearErrors
    FileOpen $1 "$INSTDIR\Quadra.exe" a
    ${If} ${Errors}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Quadra is open. Close it, then press Retry." /SD IDCANCEL IDRETRY retry
      SetErrorLevel 3
      Quit
    ${EndIf}
    FileClose $1
  ${EndIf}
!macroend

; Leaves "taken" in $0 if the folder holds someone else's files. Uninstalling
; deletes folders by name, so Quadra must not move in with other things.
Function CheckFolder
  StrCpy $0 "free"
  ${If} ${FileExists} "$INSTDIR\Quadra.exe"
    Return
  ${EndIf}
  FindFirst $1 $2 "$INSTDIR\*.*"
  ${DoWhile} $2 != ""
    ; projects and extensions stay behind after an uninstall, so they don't count
    ${If} $2 != "."
    ${AndIf} $2 != ".."
    ${AndIf} $2 != "projects"
    ${AndIf} $2 != "extensions"
      StrCpy $0 "taken"
    ${EndIf}
    FindNext $1 $2
  ${Loop}
  FindClose $1
FunctionEnd

; Greys out the Install button
Function .onVerifyInstDir
  Call CheckFolder
  ${If} $0 == "taken"
    Abort
  ${EndIf}
FunctionEnd

Function DesktopShortcut
  SetOutPath "$INSTDIR"
  CreateShortcut "$DESKTOP\Quadra.lnk" "$INSTDIR\Quadra.exe"
  FileOpen $1 "${DESKTOP_MARK}" w
  FileClose $1
FunctionEnd

Section
  ; Again here, a silent install skips the pages
  Call CheckFolder
  ${If} $0 == "taken"
    SetErrorLevel 2
    Abort "$INSTDIR already holds other files."
  ${EndIf}
  !insertmacro CloseQuadraFirst

  SetOutPath "$INSTDIR"
  File "/oname=Quadra.exe" "${APP}"
  File "Read me.txt"
  WriteUninstaller "$INSTDIR\${UNINSTALLER}"

  CreateDirectory "${MENU}"
  CreateShortcut "${MENU}\Quadra.lnk" "$INSTDIR\Quadra.exe"
  CreateShortcut "${MENU}\Uninstall Quadra.lnk" "$INSTDIR\${UNINSTALLER}"
SectionEnd

Section "Uninstall"
  !insertmacro CloseQuadraFirst

  Delete "$INSTDIR\Quadra.exe"
  Delete "$INSTDIR\Read me.txt"
  ${If} ${FileExists} "${DESKTOP_MARK}"
    Delete "$DESKTOP\Quadra.lnk"
    Delete "${DESKTOP_MARK}"
  ${EndIf}
  !insertmacro RemoveTree "$INSTDIR\data"
  !insertmacro RemoveTree "$INSTDIR\packs"
  ${If} ${FileExists} "$INSTDIR\projects\*.*"
    MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION "Delete your projects too?$\n$\n$INSTDIR\projects$\n$\nChoose No to keep your work." /SD IDNO IDNO keep
    !insertmacro RemoveTree "$INSTDIR\projects"
    keep:
  ${EndIf}
  Delete "$INSTDIR\${UNINSTALLER}"
  ; Only goes when nothing is left in it
  RMDir "$INSTDIR"

  Delete "${MENU}\Quadra.lnk"
  Delete "${MENU}\Uninstall Quadra.lnk"
  RMDir "${MENU}"
SectionEnd
