#!/usr/bin/env python3
"""Finder presentation for the DM Board disk image.

  dsstore.py <out/.DS_Store> <App Name.app>   icon-view layout: app on the left,
                                              Applications shortcut on the right
  dsstore.py --open-on-mount <raw-hfs-image>  make Finder open the window on mount
"""
import struct, sys


def layout(path, app):
    from ds_store import DSStore
    with DSStore.open(path, "w+") as d:
        d["."]["vSrn"] = ("long", 1)
        d["."]["bwsp"] = {
            "WindowBounds": "{{200, 160}, {640, 420}}",
            "ShowStatusBar": False, "ShowToolbar": False, "ShowTabView": False,
            "ShowPathbar": False, "ShowSidebar": False, "ContainerShowSidebar": False,
            "PreviewPaneVisibility": False, "SidebarWidth": 0,
        }
        d["."]["icvp"] = {
            "viewOptionsVersion": 1, "backgroundType": 0, "arrangeBy": "none",
            "iconSize": 128.0, "textSize": 13.0, "labelOnBottom": True,
            "gridSpacing": 100.0, "gridOffsetX": 0.0, "gridOffsetY": 0.0,
            "showIconPreview": False, "showItemInfo": False,
            "scrollPositionX": 0.0, "scrollPositionY": 0.0,
        }
        d["."]["icvl"] = ("type", b"icnv")
        d[app]["Iloc"] = (170, 190)
        d["Applications"]["Iloc"] = (470, 190)


def open_on_mount(image):
    """Set finderInfo[2] of the HFS+ volume header (and its backup copy) to the root folder."""
    with open(image, "r+b") as f:
        f.seek(0, 2)
        size = f.tell()
        for off in (1024, size - 1024):
            f.seek(off)
            if f.read(2) not in (b"H+", b"HX"):
                raise SystemExit(f"no HFS+ volume header at offset {off}")
            f.seek(off + 80 + 2 * 4)
            f.write(struct.pack(">I", 2))


if __name__ == "__main__":
    if sys.argv[1] == "--open-on-mount":
        open_on_mount(sys.argv[2])
    else:
        layout(sys.argv[1], sys.argv[2])
