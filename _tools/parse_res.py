"""从 resources.arsc 里抽出配色 / 尺寸 / 样式 —— 这是「偷师」的核心。

APK 的 resources.arsc 是二进制资源表，resource name 与 value 都在里面。
androguard 4.x 的 ARSCParser 已经提供：
  get_color_resources() / get_dimen_resources() / get_string_resources()

用法: python parse_res.py <apk_key>
输出: _research/apk/<key>/extract/{colors,dimens,strings}.txt
"""
import json
import os
import sys
from collections import Counter

from loguru import logger

logger.remove()  # androguard 的 DEBUG 日志会淹没输出

from androguard.core.axml import ARSCParser, AXMLPrinter  # noqa: E402

ROOT = r"C:\Users\95959\WeChatProjects\_research\apk"


def argb_to_hex(v):
    try:
        n = int(v)
    except Exception:
        return str(v)
    if n < 0:
        n += 1 << 32
    a = (n >> 24) & 0xFF
    r = (n >> 16) & 0xFF
    g = (n >> 8) & 0xFF
    b = n & 0xFF
    return f"#{a:02X}{r:02X}{g:02X}{b:02X}" if a != 0xFF else f"#{r:02X}{g:02X}{b:02X}"


def norm(entry):
    """androguard 各版本返回结构略有差别，统一成 (name, value, config)。"""
    if isinstance(entry, (list, tuple)):
        if len(entry) == 3:
            return entry
        if len(entry) == 2:
            return entry[0], entry[1], ""
    return None, entry, ""


def dump(key):
    base = os.path.join(ROOT, key, "base")
    arsc_path = os.path.join(base, "resources.arsc")
    if not os.path.exists(arsc_path):
        print(f"[{key}] 找不到 resources.arsc", flush=True)
        return
    arsc = ARSCParser(open(arsc_path, "rb").read())
    pkg = arsc.get_packages_names()[0]
    outdir = os.path.join(ROOT, key, "extract")
    os.makedirs(outdir, exist_ok=True)

    print(f"[{key}] 解析 resources.arsc（package={pkg}）…", flush=True)

    # ---------- 颜色 ----------
    try:
        raw = arsc.get_color_resources(pkg)
    except Exception as e:
        raw = {}
        print(f"[{key}] color ERR {e}", flush=True)
    colors = {}
    for rid, entry in (raw.items() if isinstance(raw, dict) else []):
        name, value, _cfg = norm(entry)
        if name is None:
            continue
        colors[name] = argb_to_hex(value)
    with open(os.path.join(outdir, "colors.txt"), "w", encoding="utf-8") as f:
        for k in sorted(colors):
            f.write(f"{k} = {colors[k]}\n")
    print(f"[{key}]   颜色 {len(colors)} 条 → colors.txt", flush=True)

    # ---------- 尺寸 ----------
    try:
        raw = arsc.get_dimen_resources(pkg)
    except Exception as e:
        raw = {}
        print(f"[{key}] dimen ERR {e}", flush=True)
    dimens = {}
    for rid, entry in (raw.items() if isinstance(raw, dict) else []):
        name, value, _cfg = norm(entry)
        if name is None:
            continue
        dimens[name] = value
    with open(os.path.join(outdir, "dimens.txt"), "w", encoding="utf-8") as f:
        for k in sorted(dimens):
            f.write(f"{k} = {dimens[k]}\n")
    print(f"[{key}]   尺寸 {len(dimens)} 条 → dimens.txt", flush=True)

    # ---------- 字符串（挑跟 UI 有关的：字号/字体/圆角/动画）----------
    try:
        raw = arsc.get_string_resources(pkg)
    except Exception as e:
        raw = {}
        print(f"[{key}] string ERR {e}", flush=True)
    hits = {}
    KEY = ("font", "text_size", "corner", "radius", "elevation", "shadow",
           "spacing", "padding", "margin", "duration", "alpha", "weight")
    for rid, entry in (raw.items() if isinstance(raw, dict) else []):
        name, value, _cfg = norm(entry)
        if not isinstance(name, str):
            continue
        low = name.lower()
        if any(k in low for k in KEY):
            hits[name] = value
    with open(os.path.join(outdir, "strings_ui.txt"), "w", encoding="utf-8") as f:
        for k in sorted(hits):
            f.write(f"{k} = {hits[k]}\n")
    print(f"[{key}]   UI 相关字符串 {len(hits)} 条 → strings_ui.txt", flush=True)

    # ---------- 汇总：颜色里出现频率最高的实色 ----------
    solid = Counter(v for v in colors.values() if v.startswith("#") and len(v) == 7)
    print(f"[{key}]   最高频实色: {solid.most_common(12)}", flush=True)

    with open(os.path.join(outdir, "summary.json"), "w", encoding="utf-8") as f:
        json.dump({"colors": len(colors), "dimens": len(dimens),
                   "top_colors": solid.most_common(40)}, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    keys = sys.argv[1:] or ["apple-music", "apple-classical"]
    for k in keys:
        dump(k)
    print("[done]", flush=True)
