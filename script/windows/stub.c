// DM Board for Windows: the program behind the Start menu entry and the icon in the
// notification area.
//
// A windowed program (so no console flashes up) that runs
//   <folder>\runtime\node.exe <folder>\app\launcher.cjs [arguments]
// hidden.
//
//   DM Board.exe              starts the server, opens the dashboard and stays in the
//                             notification area for as long as the server runs. Click the
//                             icon to bring the dashboard back; right-click it for Quit,
//                             which stops the server. Logging off stops it too. Started a
//                             second time, it only brings the dashboard back.
//   DM Board.exe <arguments>  passes them to the launcher, waits and returns its exit
//                             code (--quit, --no-browser, ...). --quit also waits for the
//                             icon in the notification area to go away.
//
// When a plain launch fails it shows the message the launcher left in
// %LOCALAPPDATA%\DM Board\logs\last-error.txt.
#include <windows.h>
#include <shellapi.h>
#include <wchar.h>

#define MAXP 32768
#define WM_TRAY (WM_APP + 1)
#define ID_OPEN 1
#define ID_QUIT 2
#define TRAY_MUTEX L"Local\\DMBoard.Tray"

static wchar_t dir[MAXP], cmd[MAXP * 2 + 64], errPath[MAXP], wide[2048];
static NOTIFYICONDATAW nid;
static UINT taskbarCreated;
static HANDLE server;          // launcher.cjs --foreground; it lives exactly as long as the server
static BOOL quitting;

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

// Starts the launcher hidden. Returns its process handle, or NULL.
static HANDLE launch(const wchar_t *args) {
  STARTUPINFOW si;
  PROCESS_INFORMATION pi;
  _snwprintf(cmd, sizeof(cmd) / sizeof(cmd[0]) - 1, L"\"%ls\\runtime\\node.exe\" \"%ls\\app\\launcher.cjs\" %ls", dir, dir, args);
  ZeroMemory(&si, sizeof(si));
  si.cb = sizeof(si);
  if (!CreateProcessW(NULL, cmd, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, dir, &si, &pi)) return NULL;
  CloseHandle(pi.hThread);
  return pi.hProcess;
}

// Runs the launcher and waits. Returns its exit code, or 72 when it could not be started.
static DWORD run(const wchar_t *args, DWORD timeout) {
  DWORD code = 73;
  HANDLE h = launch(args);
  if (!h) return 72;
  WaitForSingleObject(h, timeout);
  GetExitCodeProcess(h, &code);
  CloseHandle(h);
  return code;
}

static void openDashboard(void) {
  HANDLE h = launch(L"--open");
  if (h) CloseHandle(h);
}

// Stops the server, and with it the launcher this program is waiting for.
static void stopServer(void) {
  if (quitting) return;
  quitting = TRUE;
  run(L"--quit", 20000);
  if (server && WaitForSingleObject(server, 10000) != WAIT_OBJECT_0) TerminateProcess(server, 1);
}

static LRESULT CALLBACK windowProc(HWND w, UINT msg, WPARAM wp, LPARAM lp) {
  if (msg == WM_TRAY) {
    if (lp == WM_LBUTTONUP || lp == WM_LBUTTONDBLCLK) {
      openDashboard();
    } else if (lp == WM_RBUTTONUP || lp == WM_CONTEXTMENU) {
      POINT pt;
      HMENU menu = CreatePopupMenu();
      GetCursorPos(&pt);
      AppendMenuW(menu, MF_STRING, ID_OPEN, L"Open Dashboard");
      AppendMenuW(menu, MF_SEPARATOR, 0, NULL);
      AppendMenuW(menu, MF_STRING, ID_QUIT, L"Quit DM Board");
      SetMenuDefaultItem(menu, ID_OPEN, FALSE);
      SetForegroundWindow(w);     // without this the menu stays open when clicking elsewhere
      int pick = TrackPopupMenu(menu, TPM_RIGHTBUTTON | TPM_RETURNCMD | TPM_NONOTIFY, pt.x, pt.y, 0, w, NULL);
      PostMessageW(w, WM_NULL, 0, 0);
      DestroyMenu(menu);
      if (pick == ID_OPEN) openDashboard();
      if (pick == ID_QUIT) { stopServer(); DestroyWindow(w); }
    }
    return 0;
  }
  if (msg == taskbarCreated && taskbarCreated) {   // Explorer restarted: put the icon back
    Shell_NotifyIconW(NIM_ADD, &nid);
    return 0;
  }
  switch (msg) {
    case WM_CLOSE: stopServer(); DestroyWindow(w); return 0;
    case WM_QUERYENDSESSION: return TRUE;
    case WM_ENDSESSION: if (wp) stopServer(); return 0;
    case WM_DESTROY: PostQuitMessage(0); return 0;
  }
  return DefWindowProcW(w, msg, wp, lp);
}

int WINAPI WinMain(HINSTANCE inst, HINSTANCE prev, LPSTR unused, int show) {
  (void)prev; (void)unused; (void)show;
  DWORD n = GetModuleFileNameW(NULL, dir, MAXP);
  if (n == 0 || n >= MAXP) return 70;
  wchar_t *slash = wcsrchr(dir, L'\\');
  if (!slash) return 71;
  *slash = 0;

  const wchar_t *args = arguments();
  if (*args) {
    DWORD code = run(args, INFINITE);
    if (wcsstr(args, L"--quit")) {
      // Setup replaces this program next, so wait until the copy in the notification area has gone.
      for (int i = 0; i < 150; i++) {
        HANDLE m = OpenMutexW(SYNCHRONIZE, FALSE, TRAY_MUTEX);
        if (!m) break;
        CloseHandle(m);
        Sleep(100);
      }
    }
    return (int)code;
  }

  HANDLE mutex = CreateMutexW(NULL, FALSE, TRAY_MUTEX);
  if (mutex && GetLastError() == ERROR_ALREADY_EXISTS) {
    CloseHandle(mutex);
    return (int)run(L"--open", INFINITE);   // already running: bring the dashboard back
  }

  server = launch(L"--foreground");
  if (!server) {
    showError(L"DM Board could not start its runtime. Install DM Board again.");
    return 72;
  }

  WNDCLASSW wc;
  ZeroMemory(&wc, sizeof(wc));
  wc.lpfnWndProc = windowProc;
  wc.hInstance = inst;
  wc.lpszClassName = L"DMBoardTray";
  RegisterClassW(&wc);
  // Never shown. A top-level window (not a message-only one) so that it is told about
  // log-off and about Explorer restarting.
  HWND window = CreateWindowExW(0, wc.lpszClassName, L"DM Board", WS_OVERLAPPED, 0, 0, 0, 0, NULL, NULL, inst, NULL);
  taskbarCreated = RegisterWindowMessageW(L"TaskbarCreated");

  ZeroMemory(&nid, sizeof(nid));
  nid.cbSize = sizeof(nid);
  nid.hWnd = window;
  nid.uID = 1;
  nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
  nid.uCallbackMessage = WM_TRAY;
  nid.hIcon = (HICON)LoadImageW(inst, MAKEINTRESOURCEW(1), IMAGE_ICON, GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON), 0);
  wcscpy(nid.szTip, L"DM Board");
  Shell_NotifyIconW(NIM_ADD, &nid);

  BOOL running = TRUE;
  while (running) {
    DWORD r = MsgWaitForMultipleObjects(1, &server, FALSE, INFINITE, QS_ALLINPUT);
    if (r == WAIT_OBJECT_0) break;          // the launcher ended, so the server has stopped
    if (r == WAIT_FAILED) break;
    MSG m;
    while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) {
      if (m.message == WM_QUIT) { running = FALSE; break; }
      TranslateMessage(&m);
      DispatchMessageW(&m);
    }
  }

  Shell_NotifyIconW(NIM_DELETE, &nid);
  DWORD code = 73;
  GetExitCodeProcess(server, &code);
  CloseHandle(server);
  if (mutex) CloseHandle(mutex);
  if (quitting) return 0;
  if (code != 0) showError(L"DM Board could not start. See the log in %LOCALAPPDATA%\\DM Board\\logs.");
  return (int)code;
}
