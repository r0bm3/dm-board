#!/usr/bin/env python3
"""Checks that a Windows binary is the kind the package expects.
   pe.py gui|console|dll <file>   (64-bit x86; windowed program, console program, or DLL)"""
import struct, sys

kind, path = sys.argv[1], sys.argv[2]
d = open(path, "rb").read()
pe = struct.unpack_from("<I", d, 0x3C)[0]
assert d[:2] == b"MZ" and d[pe:pe + 4] == b"PE\0\0", f"{path}: not a Windows binary"
machine, nsec = struct.unpack_from("<HH", d, pe + 4)
optsize, flags = struct.unpack_from("<HH", d, pe + 20)
opt = pe + 24
magic = struct.unpack_from("<H", d, opt)[0]
subsystem = struct.unpack_from("<H", d, opt + 68)[0]
sections = [d[opt + optsize + i * 40:opt + optsize + i * 40 + 8].rstrip(b"\0").decode() for i in range(nsec)]
assert machine == 0x8664 and magic == 0x20B, f"{path}: not 64-bit x86"
is_dll = bool(flags & 0x2000)
if kind == "dll":
    assert is_dll, f"{path}: not a DLL"
else:
    assert not is_dll, f"{path}: is a DLL"
    want = {"gui": 2, "console": 3}[kind]
    assert subsystem == want, f"{path}: subsystem {subsystem}, expected {want}"
    if kind == "gui":
        assert ".rsrc" in sections, f"{path}: icon and version resources are missing"
print(f"ok: {path.split('/')[-1]} ({kind}, x86-64, {len(d) // 1024} KB)")
