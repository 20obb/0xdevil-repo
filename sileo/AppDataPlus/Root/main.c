// appdataplus-root: one file operation as root for App Data Plus, which asks for it in Rootful mode where SpringBoard itself may not.
// It is setuid root, so it serves SpringBoard only. The answer on stderr is "OK" or what went wrong.
// What it makes belongs to the owner of the folder it is in; a file that is replaced keeps owner and mode.
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <dirent.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
#ifdef __APPLE__
#include <copyfile.h>
extern int proc_pidpath(int pid, void *buffer, uint32_t size);
static bool mayAsk(void) { char p[4096] = ""; return proc_pidpath(getppid(), p, sizeof p) > 0 && !strcmp(p, "/System/Library/CoreServices/SpringBoard.app/SpringBoard"); }
static void extras(int from, int to) { fcopyfile(from, to, NULL, COPYFILE_XATTR | COPYFILE_ACL); }
#else       // the test on Linux
static bool mayAsk(void) { return !getenv("NOT_SPRINGBOARD"); }
static void extras(int from, int to) { (void)from; (void)to; }
#endif

static int owner(const char *path, struct stat *s) { char f[PATH_MAX]; snprintf(f, sizeof f, "%s", path); char *slash = strrchr(f, '/'); if (!slash) { errno = EINVAL; return -1; } slash[slash == f] = 0; return stat(f, s); }
static int line(const char *path, const char *name) {
    struct stat s; if (lstat(path, &s)) return -1;
    printf("%c %lld %lld %s", S_ISDIR(s.st_mode) ? 'd' : S_ISLNK(s.st_mode) ? 'l' : S_ISREG(s.st_mode) ? 'f' : 'o', (long long)s.st_size, (long long)s.st_mtime, name); putchar(0); return 0;
}
static int ls(const char *path) {
    DIR *d = opendir(path); if (!d) return -1; char p[PATH_MAX];
    for (struct dirent *e; (e = readdir(d));) if (strcmp(e->d_name, ".") && strcmp(e->d_name, "..")) { snprintf(p, sizeof p, "%s/%s", path, e->d_name); line(p, e->d_name); }
    closedir(d); return 0;
}
static long long pour(int from, int to) {        // -1: not everything
    static char b[1 << 16]; long long all = 0;
    for (;;) { ssize_t n = read(from, b, sizeof b); if (n < 0 && errno == EINTR) continue; if (n <= 0) return n ? -1 : all; for (ssize_t w, at = 0; at < n; at += w) if ((w = write(to, b + at, n - at)) < 0) { if (errno != EINTR) return -1; w = 0; } all += n; }
}
static int cat(const char *path) {
    int f = open(path, O_RDONLY | O_NONBLOCK); struct stat s; if (f < 0 || fstat(f, &s)) return -1; if (!S_ISREG(s.st_mode)) { errno = EINVAL; return -1; }
    return pour(f, 1) < 0 ? -1 : 0;
}
static int finish(const char *temp, const char *to, int f, int result) { int e = errno; if (!result && fsync(f)) { result = -1; e = errno; } close(f); if (!result && rename(temp, to)) { result = -1; e = errno; } if (result) unlink(temp); errno = e; return result; }
static int put(const char *path, long long size) {       // whole or not at all: the old file stays until the new one is complete
    char to[PATH_MAX], temp[PATH_MAX]; struct stat s; int old = -1;
    if (!lstat(path, &s)) { if (!realpath(path, to)) return -1; old = open(to, O_RDONLY | O_NONBLOCK); if (old < 0 || fstat(old, &s)) return -1; if (!S_ISREG(s.st_mode)) { errno = EINVAL; return -1; } }
    else { if (errno != ENOENT || owner(path, &s)) return -1; s.st_mode = 0644; snprintf(to, sizeof to, "%s", path); }
    if (snprintf(temp, sizeof temp, "%s.XXXXXX", to) >= (int)sizeof temp) { errno = ENAMETOOLONG; return -1; }
    int f = mkstemp(temp); if (f < 0) return -1; if (old >= 0) extras(old, f);
    long long got = pour(0, f); if (got >= 0 && got != size) { errno = EPIPE; got = -1; }
    return finish(temp, to, f, got < 0 || fchown(f, s.st_uid, s.st_gid) || fchmod(f, s.st_mode & 07777) ? -1 : 0);
}
static int cp(const char *from, const char *to) {
    struct stat s, o, t; if (lstat(from, &s) || owner(to, &o)) return -1; if (!lstat(to, &t)) { errno = EEXIST; return -1; }
    if (S_ISLNK(s.st_mode)) { char l[PATH_MAX]; ssize_t n = readlink(from, l, sizeof l - 1); if (n < 0) return -1; l[n] = 0; return symlink(l, to) || lchown(to, o.st_uid, o.st_gid) ? -1 : 0; }
    if (!S_ISREG(s.st_mode)) { errno = EINVAL; return -1; }
    char temp[PATH_MAX]; if (snprintf(temp, sizeof temp, "%s.XXXXXX", to) >= (int)sizeof temp) { errno = ENAMETOOLONG; return -1; }
    int a = open(from, O_RDONLY | O_NOFOLLOW | O_NONBLOCK); if (a < 0) return -1; int f = mkstemp(temp); if (f < 0) return -1; extras(a, f);
    return finish(temp, to, f, pour(a, f) < 0 || fchown(f, o.st_uid, o.st_gid) || fchmod(f, s.st_mode & 0777) ? -1 : 0);       // (0777: no copy is setuid)
}
static int mv(const char *from, const char *to) {
    struct stat a, b; if (lstat(from, &a)) return -1; if (!lstat(to, &b) && (a.st_ino != b.st_ino || a.st_dev != b.st_dev)) { errno = EEXIST; return -1; }       // (the same one: only its case changes)
    return rename(from, to);
}
static int rm(const char *path) { struct stat s; return lstat(path, &s) ? -1 : S_ISDIR(s.st_mode) ? rmdir(path) : unlink(path); }       // never a full folder at once
static int folder(const char *path) { struct stat o; return owner(path, &o) || mkdir(path, 0755) || lchown(path, o.st_uid, o.st_gid) ? -1 : 0; }

int main(int n, char **a) {
    if (!mayAsk()) { fputs("Only SpringBoard may ask.", stderr); return 1; }
    if (setgid(0) || setuid(0) || getuid()) { fputs("The jailbreak gave no root.", stderr); return 1; }
    umask(022); int r; errno = EINVAL; for (int i = 2; i < n && !(i == 3 && !strcmp(a[1], "put")); i++) if (a[i][0] != '/') { fputs("Not a whole path.", stderr); return 1; }
#define IS(name, count) (n == (count) + 2 && !strcmp(a[1], name))
    r = IS("ls", 1) ? ls(a[2]) : IS("stat", 1) ? line(a[2], "") : IS("cat", 1) ? cat(a[2]) : IS("writable", 1) ? access(a[2], W_OK) : IS("put", 2) ? put(a[2], atoll(a[3])) : IS("rm", 1) ? rm(a[2]) : IS("mkdir", 1) ? folder(a[2]) : IS("mv", 2) ? mv(a[2], a[3]) : IS("cp", 2) ? cp(a[2], a[3]) : -1;
    if (!r) r = fflush(stdout);
    fputs(r ? strerror(errno) : "OK", stderr); return !!r;
}
