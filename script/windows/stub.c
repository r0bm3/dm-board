// DM Board launcher stub for Windows.
// A windowed program (so no console flashes up) that runs
//   <folder>\runtime\node.exe <folder>\app\launcher.cjs [arguments]
// hidden, waits for it, and returns its exit code. When a plain launch fails it shows
// the message the launcher left in %LOCALAPPDATA%\DM Board\logs\last-error.txt.
#include <windows.h>
#include <wchar.h>

#define MAXP 32768
static wchar_t dir[MAXP], cmd[MAXP * 2 + 64], errPath[MAXP], wide[2048];

// The part of the command line after the program name.
static const wchar_t *arguments(void) {
  const wchar_t *p = GetCommandLineW();
  if (*p == L'"') {
    for (p++; *p && *p != L'"'; p++) {}
    if (*p) p++;
  } else {
    while (*p && *p != L' ' && *p != L'\t') p++;
  }
  while (*p == L' ' || *p == L'\t') p++;
  return p;
}

static void showError(const wchar_t *fallback) {
  char utf8[4096];
  DWORD got = 0;
  const wchar_t *text = fallback;
  if (GetEnvironmentVariableW(L"LOCALAPPDATA", errPath, MAXP - 64)) {
    wcscat(errPath, L"\\DM Board\\logs\\last-error.txt");
    HANDLE f = CreateFileW(errPath, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, 0, NULL);
    if (f != INVALID_HANDLE_VALUE) {
      if (ReadFile(f, utf8, sizeof(utf8) - 1, &got, NULL) && got > 0) {
        int n = MultiByteToWideChar(CP_UTF8, 0, utf8, (int)got, wide, 2047);
        if (n > 0) { wide[n] = 0; text = wide; }
      }
      CloseHandle(f);
    }
  }
  MessageBoxW(NULL, text, L"DM Board", MB_OK | MB_ICONERROR);
}

int WINAPI WinMain(HINSTANCE inst, HINSTANCE prev, LPSTR unused, int show) {
  (void)inst; (void)prev; (void)unused; (void)show;
  DWORD n = GetModuleFileNameW(NULL, dir, MAXP);
  if (n == 0 || n >= MAXP) return 70;
  wchar_t *slash = wcsrchr(dir, L'\\');
  if (!slash) return 71;
  *slash = 0;

  const wchar_t *args = arguments();
  _snwprintf(cmd, sizeof(cmd) / sizeof(cmd[0]) - 1, L"\"%ls\\runtime\\node.exe\" \"%ls\\app\\launcher.cjs\" %ls", dir, dir, args);

  STARTUPINFOW si;
  PROCESS_INFORMATION pi;
  ZeroMemory(&si, sizeof(si));
  si.cb = sizeof(si);
  if (!CreateProcessW(NULL, cmd, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, dir, &si, &pi)) {
    if (!*args) showError(L"DM Board could not start its runtime. Install DM Board again.");
    return 72;
  }
  WaitForSingleObject(pi.hProcess, INFINITE);
  DWORD code = 73;
  GetExitCodeProcess(pi.hProcess, &code);
  CloseHandle(pi.hProcess);
  CloseHandle(pi.hThread);
  if (code != 0 && !*args) showError(L"DM Board could not start. See the log in %LOCALAPPDATA%\\DM Board\\logs.");
  return (int)code;
}
