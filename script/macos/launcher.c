// DM Board for macOS: the program behind the Dock icon.
//
// It starts Contents/Resources/launch.sh --foreground (which starts the server and opens
// the dashboard) and then stays in the Dock for as long as the server runs:
//   click the icon, or open the app again   the dashboard comes back
//   Quit (Dock menu, Cmd-Q, log out)        the server is stopped, then the app ends
//   the server stops by itself              the app ends
//
// A native program is needed anyway: macOS treats an app whose main executable is a
// script as Intel-only and offers to install Rosetta on Apple Silicon.
//
// The release is cross-compiled on Linux, where there is no macOS SDK to link against,
// so AppKit and the Objective-C runtime are loaded by name at run time. Building on a
// Mac with `xcrun clang launcher.c` gives the same program.
#include <dlfcn.h>
#include <limits.h>
#include <mach-o/dyld.h>
#include <signal.h>
#include <spawn.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

extern char **environ;

typedef void *id;
typedef void *SEL;
#if defined(__arm64__) || defined(__aarch64__)
typedef _Bool OBool;            // BOOL is a real bool on Apple Silicon
#define BOOL_T "B"
#else
typedef signed char OBool;      // and a signed char on Intel
#define BOOL_T "c"
#endif

static id (*getClass)(const char *);
static SEL (*selector)(const char *);
static id (*allocClass)(id, const char *, size_t);
static void (*registerClass)(id);
static OBool (*addMethod)(id, SEL, void *, const char *);
static void *msgSend;           // objc_msgSend, cast to the exact shape of every call

#define SEL_(name) selector(name)
#define CALL0(ret, obj, name) ((ret (*)(id, SEL))msgSend)((id)(obj), SEL_(name))
#define CALL1(ret, obj, name, t1, a1) ((ret (*)(id, SEL, t1))msgSend)((id)(obj), SEL_(name), (a1))
#define CALL3(ret, obj, name, t1, a1, t2, a2, t3, a3) ((ret (*)(id, SEL, t1, t2, t3))msgSend)((id)(obj), SEL_(name), (a1), (a2), (a3))

static char script[PATH_MAX + 64];
static pid_t server = 0;        // launch.sh --foreground; it lives exactly as long as the server
static int serverGone = 0;
static volatile sig_atomic_t asked = 0;
static id app;

static pid_t start(const char *mode) {
  pid_t pid = 0;
  char *args[] = {"/bin/bash", script, (char *)mode, NULL};
  return posix_spawn(&pid, "/bin/bash", NULL, NULL, args, environ) == 0 ? pid : 0;
}

static id string(const char *s) { return CALL1(id, getClass("NSString"), "stringWithUTF8String:", const char *, s); }

static id menuItem(const char *title, const char *action, const char *key, id target) {
  id item = CALL3(id, CALL0(id, getClass("NSMenuItem"), "alloc"), "initWithTitle:action:keyEquivalent:", id, string(title), SEL, SEL_(action), id, string(key));
  if (target) CALL1(void, item, "setTarget:", id, target);
  return item;
}

static void onSignal(int sig) { (void)sig; asked = 1; }

// ---- delegate methods

static void openDashboard(id self, SEL cmd, id sender) {
  (void)self; (void)cmd; (void)sender;
  start("--open");
}

// Clicking the Dock icon, or opening the app while it is running.
static OBool reopen(id self, SEL cmd, id sender, OBool visible) {
  (void)self; (void)cmd; (void)sender; (void)visible;
  start("--open");
  return 0;
}

static id dockMenu(id self, SEL cmd, id sender) {
  (void)cmd; (void)sender;
  id menu = CALL0(id, CALL0(id, getClass("NSMenu"), "alloc"), "init");
  CALL1(void, menu, "addItem:", id, menuItem("Open Dashboard", "openDashboard:", "", self));
  return CALL0(id, menu, "autorelease");   // macOS adds Quit itself
}

// Every way of quitting the app ends up here: stop the server first.
static unsigned long shouldTerminate(id self, SEL cmd, id sender) {
  (void)self; (void)cmd; (void)sender;
  if (!serverGone) {
    int status;
    pid_t quit = start("--quit");
    if (quit > 0) waitpid(quit, &status, 0);
    if (server > 0) {
      kill(server, SIGTERM);
      for (int i = 0; i < 100 && waitpid(server, &status, WNOHANG) == 0; i++) usleep(50000);
    }
    serverGone = 1;
  }
  return 1;   // NSTerminateNow
}

static void tick(id self, SEL cmd, id timer) {
  (void)self; (void)cmd; (void)timer;
  int status;
  pid_t pid;
  while ((pid = waitpid(-1, &status, WNOHANG)) > 0) {
    if (pid == server) serverGone = 1;
  }
  if (serverGone || asked) {
    asked = 0;
    CALL1(void, app, "terminate:", id, NULL);
  }
}

int main(void) {
  char exe[PATH_MAX];
  char real[PATH_MAX];
  uint32_t size = sizeof(exe);
  if (_NSGetExecutablePath(exe, &size) != 0) return 70;
  if (!realpath(exe, real)) return 71;
  char *slash = strrchr(real, '/');          // .../Contents/MacOS/DM Board
  if (!slash) return 72;
  *slash = '\0';
  slash = strrchr(real, '/');                // .../Contents/MacOS
  if (!slash) return 73;
  *slash = '\0';                             // .../Contents
  snprintf(script, sizeof(script), "%s/Resources/launch.sh", real);

  void *objc = dlopen("/usr/lib/libobjc.A.dylib", RTLD_NOW | RTLD_GLOBAL);
  void *appkit = dlopen("/System/Library/Frameworks/AppKit.framework/AppKit", RTLD_NOW | RTLD_GLOBAL);
  if (objc) {
    getClass = (id (*)(const char *))dlsym(objc, "objc_getClass");
    selector = (SEL (*)(const char *))dlsym(objc, "sel_registerName");
    allocClass = (id (*)(id, const char *, size_t))dlsym(objc, "objc_allocateClassPair");
    registerClass = (void (*)(id))dlsym(objc, "objc_registerClassPair");
    addMethod = (OBool (*)(id, SEL, void *, const char *))dlsym(objc, "class_addMethod");
    msgSend = dlsym(objc, "objc_msgSend");
  }
  if (!appkit || !getClass || !selector || !allocClass || !registerClass || !addMethod || !msgSend || !getClass("NSApplication")) {
    // No Dock icon without AppKit, but the board itself can still run.
    char *args[] = {"/bin/bash", script, NULL};
    execv("/bin/bash", args);
    perror("DM Board: could not start launch.sh");
    return 74;
  }

  CALL0(id, CALL0(id, getClass("NSAutoreleasePool"), "alloc"), "init");
  app = CALL0(id, getClass("NSApplication"), "sharedApplication");
  CALL1(OBool, app, "setActivationPolicy:", long, 0L);   // a regular app: Dock icon and menu bar

  id cls = allocClass(getClass("NSObject"), "DMBoardApp", 0);
  addMethod(cls, SEL_("openDashboard:"), (void *)openDashboard, "v@:@");
  addMethod(cls, SEL_("applicationShouldHandleReopen:hasVisibleWindows:"), (void *)reopen, BOOL_T "@:@" BOOL_T);
  addMethod(cls, SEL_("applicationDockMenu:"), (void *)dockMenu, "@@:@");
  addMethod(cls, SEL_("applicationShouldTerminate:"), (void *)shouldTerminate, "Q@:@");
  addMethod(cls, SEL_("tick:"), (void *)tick, "v@:@");
  registerClass(cls);
  id delegate = CALL0(id, CALL0(id, cls, "alloc"), "init");
  CALL1(void, app, "setDelegate:", id, delegate);

  // Menu bar: DM Board > Open Dashboard, Quit DM Board.
  id bar = CALL0(id, CALL0(id, getClass("NSMenu"), "alloc"), "init");
  id top = CALL0(id, CALL0(id, getClass("NSMenuItem"), "alloc"), "init");
  id menu = CALL0(id, CALL0(id, getClass("NSMenu"), "alloc"), "init");
  CALL1(void, menu, "addItem:", id, menuItem("Open Dashboard", "openDashboard:", "o", delegate));
  CALL1(void, menu, "addItem:", id, CALL0(id, getClass("NSMenuItem"), "separatorItem"));
  CALL1(void, menu, "addItem:", id, menuItem("Quit DM Board", "terminate:", "q", NULL));
  CALL1(void, top, "setSubmenu:", id, menu);
  CALL1(void, bar, "addItem:", id, top);
  CALL1(void, app, "setMainMenu:", id, bar);

  // There is no window, so macOS would put this program to sleep (App Nap) and the
  // timer below with it. Declare the work it does for the user: keeping the board running.
  id activity = ((id (*)(id, SEL, unsigned long long, id))msgSend)(CALL0(id, getClass("NSProcessInfo"), "processInfo"), SEL_("beginActivityWithOptions:reason:"),
                                                                 0x00EFFFFFULL /* NSActivityUserInitiatedAllowingIdleSystemSleep */, string("Running the DM Board server"));
  if (activity) CALL0(id, activity, "retain");

  signal(SIGTERM, onSignal);
  signal(SIGINT, onSignal);
  signal(SIGHUP, onSignal);

  server = start("--foreground");
  if (server <= 0) return 75;

  ((id (*)(id, SEL, double, id, SEL, id, OBool))msgSend)(getClass("NSTimer"), SEL_("scheduledTimerWithTimeInterval:target:selector:userInfo:repeats:"),
                                                          0.5, delegate, SEL_("tick:"), NULL, 1);
  CALL0(void, app, "run");
  return 0;
}
