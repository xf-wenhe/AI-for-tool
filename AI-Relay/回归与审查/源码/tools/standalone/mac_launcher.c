#include <mach-o/dyld.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

extern int Py_BytesMain(int, char **);

int main(int argc, char **argv) {
    char path[PATH_MAX], archive[PATH_MAX];
    uint32_t size = sizeof(path);
    if (_NSGetExecutablePath(path, &size)) return 1;
    char *slash = strrchr(path, '/');
    if (!slash) return 1;
    *slash = 0;
    if (snprintf(archive, sizeof(archive), "%s/../Resources/AI-Relay-Review.pyz", path) >= (int)sizeof(archive)) return 1;
    char **args = calloc(argc + 4, sizeof(char *));
    if (!args) return 1;
    args[0] = RELAY_PYTHON;
    args[1] = "-B";
    args[2] = archive;
    int n = 3;
    for (int i = 1; i < argc; ++i)
        if (strncmp(argv[i], "-psn_", 5)) args[n++] = argv[i];
    if (argc == 1 && getenv("HOME")) chdir(getenv("HOME"));
    return Py_BytesMain(n, args);
}
