#!/usr/bin/env python3
"""Small Mach-O helper used by the macOS packaging script (runs on Linux or macOS).

  macho.py info <file>...          architecture, minimum OS, code-signature summary
  macho.py verify <file>...        re-hash every code page against the embedded signature
  macho.py fat <out> <thin>...     glue thin Mach-O files into one universal binary
  macho.py bundle <X.app>          check an app bundle's seal: main executable pages,
                                   Info.plist and CodeResources slots, every resource hash
"""
import base64, hashlib, os, plistlib, struct, sys

CPU = {0x01000007: "x86_64", 0x0100000C: "arm64"}
FAT_MAGIC, MH_MAGIC_64 = 0xCAFEBABE, 0xFEEDFACF
LC_CODE_SIGNATURE, LC_BUILD_VERSION, LC_VERSION_MIN_MACOSX = 0x1D, 0x32, 0x24
CD_MAGIC, ENT_MAGIC, SUPER_MAGIC, CMS_MAGIC = 0xFADE0C02, 0xFADE7171, 0xFADE0CC0, 0xFADE0B01
HASHES = {1: hashlib.sha1, 2: hashlib.sha256}


def slices(data):
    if struct.unpack(">I", data[:4])[0] == FAT_MAGIC:
        n = struct.unpack(">I", data[4:8])[0]
        for i in range(n):
            cpu, _sub, off, size, _align = struct.unpack(">iiIII", data[8 + 20 * i: 28 + 20 * i])
            yield CPU.get(cpu & 0xFFFFFFFF, hex(cpu)), off, size
    else:
        cpu = struct.unpack("<I", data[4:8])[0]
        yield CPU.get(cpu, hex(cpu)), 0, len(data)


def inspect(data, off, size, verify=False):
    s = data[off: off + size]
    magic, _cpu, _sub, _ft, ncmds, _sz, _fl, _r = struct.unpack("<IiiIIIII", s[:32])
    if magic != MH_MAGIC_64:
        raise SystemExit("not a 64-bit Mach-O")
    out = {"minos": None, "signed": False}
    p = 32
    for _ in range(ncmds):
        cmd, csz = struct.unpack("<II", s[p: p + 8])
        if cmd == LC_BUILD_VERSION:
            v = struct.unpack("<I", s[p + 12: p + 16])[0]
            out["minos"] = f"{v >> 16}.{(v >> 8) & 255}"
        elif cmd == LC_VERSION_MIN_MACOSX:
            v = struct.unpack("<I", s[p + 8: p + 12])[0]
            out["minos"] = f"{v >> 16}.{(v >> 8) & 255}"
        elif cmd == LC_CODE_SIGNATURE:
            doff, dsz = struct.unpack("<II", s[p + 8: p + 16])
            out.update(signature(s, doff, dsz, verify))
        p += csz
    return out


def signature(s, doff, dsz, verify):
    blob = s[doff: doff + dsz]
    magic, _len, count = struct.unpack(">III", blob[:12])
    if magic != SUPER_MAGIC:
        return {"signed": False}
    r = {"signed": True, "cms": False, "entitlements": [], "dirs": []}
    for i in range(count):
        _typ, o = struct.unpack(">II", blob[12 + 8 * i: 20 + 8 * i])
        m, ln = struct.unpack(">II", blob[o: o + 8])
        b = blob[o: o + ln]
        if m == CMS_MAGIC:
            r["cms"] = ln > 8          # a real (non ad-hoc) signature carries a CMS blob
        elif m == ENT_MAGIC:
            txt = b[8:].decode("utf8", "replace")
            r["entitlements"] = [k.split("</key>")[0] for k in txt.split("<key>")[1:]]
        elif m == CD_MAGIC:
            (_ver, flags, hash_off, ident_off, _nspecial, ncode, limit,
             hsize, htype, _plat, psize, _spare) = struct.unpack(">IIIIIIIBBBBI", b[8:44])
            d = {"ident": b[ident_off: b.index(b"\0", ident_off)].decode(), "flags": flags,
                 "adhoc": bool(flags & 0x2), "runtime": bool(flags & 0x10000),
                 "linker_signed": bool(flags & 0x20000), "hash": {1: "sha1", 2: "sha256"}.get(htype, htype),
                 "pages": ncode}
            h = HASHES[htype]
            d["special"] = {n: b[hash_off - n * hsize: hash_off - (n - 1) * hsize] for n in range(1, _nspecial + 1)}
            d["digest"] = lambda blob, h=h, hsize=hsize: h(blob).digest()[:hsize]
            if verify:
                page, bad = 1 << psize, 0
                for n in range(ncode):
                    want = b[hash_off + n * hsize: hash_off + (n + 1) * hsize]
                    if h(s[n * page: min((n + 1) * page, limit)]).digest()[:hsize] != want:
                        bad += 1
                d["bad_pages"] = bad
            r["dirs"].append(d)
    return r


def fat(out, thin):
    align, parts, off = 14, [], 0
    blobs = [open(t, "rb").read() for t in thin]
    off = 8 + 20 * len(blobs)
    for b in blobs:
        off = (off + (1 << align) - 1) & ~((1 << align) - 1)
        cpu, sub = struct.unpack("<ii", b[4:12])
        parts.append((cpu, sub, off, len(b)))
        off += len(b)
    with open(out, "wb") as f:
        f.write(struct.pack(">II", FAT_MAGIC, len(blobs)))
        for cpu, sub, o, n in parts:
            f.write(struct.pack(">iiIII", cpu, sub, o, n, align))
        for (cpu, sub, o, n), b in zip(parts, blobs):
            f.seek(o)
            f.write(b)


def bundle(app):
    """Independent check of what `codesign --verify` would look at."""
    c = os.path.join(app, "Contents")
    info = plistlib.load(open(os.path.join(c, "Info.plist"), "rb"))
    exe = os.path.join(c, "MacOS", info["CFBundleExecutable"])
    res_path = os.path.join(c, "_CodeSignature", "CodeResources")
    info_raw, res_raw = open(os.path.join(c, "Info.plist"), "rb").read(), open(res_path, "rb").read()
    data, problems = open(exe, "rb").read(), []
    for arch, off, size in slices(data):
        i = inspect(data, off, size, verify=True)
        if not i["signed"]:
            problems.append(f"{arch}: main executable is unsigned")
            continue
        for d in i["dirs"]:
            if d["bad_pages"]:
                problems.append(f"{arch}: {d['bad_pages']} code pages do not match")
            if d["ident"] != info["CFBundleIdentifier"]:
                problems.append(f"{arch}: identifier {d['ident']} != {info['CFBundleIdentifier']}")
            if d["special"].get(1) != d["digest"](info_raw):
                problems.append(f"{arch}: Info.plist does not match the signature")
            if d["special"].get(3) != d["digest"](res_raw):
                problems.append(f"{arch}: CodeResources does not match the signature")
        d = i["dirs"][0]
        print(f"main executable [{arch}]: {'ad hoc' if d['adhoc'] else 'signed'}, id={d['ident']}, "
              f"{len(i['dirs'])} code directories ({', '.join(x['hash'] for x in i['dirs'])}), {d['pages']} pages ok")
    sealed = plistlib.loads(res_raw)["files2"]
    on_disk = set()
    for root, _dirs, files in os.walk(c):
        for f in files:
            rel = os.path.relpath(os.path.join(root, f), c)
            # Info.plist is covered by its own signature slot; PkgInfo is exempt by Apple's default rules.
            if rel in ("Info.plist", "PkgInfo"):
                continue
            if rel != os.path.relpath(exe, c) and not rel.startswith("_CodeSignature" + os.sep):
                on_disk.add(rel)
    for rel in sorted(on_disk):
        entry = sealed.get(rel)
        if entry is None:
            problems.append(f"not sealed: {rel}")
            continue
        want = entry["hash2"] if isinstance(entry, dict) else entry
        if "cdhash" in (entry if isinstance(entry, dict) else {}):
            continue
        if hashlib.sha256(open(os.path.join(c, rel), "rb").read()).digest() != want:
            problems.append(f"hash mismatch: {rel}")
    for rel in sorted(set(sealed) - on_disk):
        if not (isinstance(sealed[rel], dict) and sealed[rel].get("optional")):
            problems.append(f"sealed but missing: {rel}")
    print(f"resources: {len(on_disk)} files on disk, {len(sealed)} sealed")
    for p in problems:
        print("PROBLEM:", p)
    sys.exit(1 if problems else 0)


def main():
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == "fat":
        return fat(args[0], args[1:])
    if cmd == "bundle":
        return bundle(args[0])
    failed = False
    for path in args:
        data = open(path, "rb").read()
        for arch, off, size in slices(data):
            i = inspect(data, off, size, verify=(cmd == "verify"))
            line = f"{path} [{arch}] min macOS {i['minos']}: "
            if not i["signed"]:
                line += "unsigned"
                failed |= arch == "arm64"      # Apple Silicon refuses unsigned code
            else:
                d = i["dirs"][0]
                kind = "ad hoc" + (" (linker)" if d["linker_signed"] else "") if d["adhoc"] else "Developer ID" if i["cms"] else "signed"
                line += f"{kind}, id={d['ident']}, hardened={d['runtime']}"
                if i["entitlements"]:
                    line += ", entitlements=" + ",".join(e.rsplit(".", 1)[-1] for e in i["entitlements"])
                if cmd == "verify":
                    bad = sum(x["bad_pages"] for x in i["dirs"])
                    line += f", pages {sum(x['pages'] for x in i['dirs'])} checked, {bad} bad"
                    failed |= bad > 0
            print(line)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
