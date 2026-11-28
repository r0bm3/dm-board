// DM Board launcher stub.
// macOS treats an app whose main executable is a script as Intel-only and offers to
// install Rosetta on Apple Silicon, so the bundle starts with this small native
// program, which hands over to Contents/Resources/launch.sh.
#include <limits.h>
#include <mach-o/dyld.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

int main(void) {
  char exe[PATH_MAX];
  char real[PATH_MAX];
  char script[PATH_MAX + 64];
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
  char *args[] = {"/bin/bash", script, NULL};
  execv("/bin/bash", args);
  perror("DM Board: could not start launch.sh");
  return 74;
}
