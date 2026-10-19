"""把 APK 里的二进制 XML 解成可读 XML。

Android 的 res/**/*.xml 和 resources.arsc 里的各资源类型都是**二进制 XML(AXML)**，
直接读是乱码。androguard 的 AXMLPrinter 能还原。

用法:
  python decode_xml.py arsc <key>      # 解 resources.arsc 里各资源类型（colors/styles/dimens…）
  python decode_xml.py files <key>     # 解 res/ 下的 layout / drawable-*.xml（矢量图形）

输出: _research/apk/<key>/xml/{arsc,files}/…
"""
import os
import sys
import traceback

from loguru import logger

logger.remove()

from androguard.core.axml import AXMLPrinter, ARSCParser  # noqa: E402

ROOT = r"C:\Users\95959\WeChatProjects\_research\apk"


def to_xml(raw):
    """bytes → 可读 XML 字符串。

    注意：androguard 4.1.4 的 get_*_resources(pkg) 返回的**已经是解码好的 XML 字节**
    （以 `<?xml` 开头），只有 res/ 下的文件才是真正的二进制 AXML。
    所以先看头部，再决定要不要过 AXMLPrinter。
    """
    if not raw:
        return None
    if raw[:5] == b"<?xml" or raw[:1] == b"<":
        return raw.decode("utf-8", "replace")
    try:
        p = AXMLPrinter(raw)
        x = p.get_xml()
        if isinstance(x, bytes):
            x = x.decode("utf-8", "replace")
        return x
    except Exception:
        return None


def do_arsc(key):
    base = os.path.join(ROOT, key, "base")
    arsc = ARSCParser(open(os.path.join(base, "resources.arsc"), "rb").read())
    pkg = arsc.get_packages_names()[0]
    out = os.path.join(ROOT, key, "xml", "arsc")
    os.makedirs(out, exist_ok=True)

    types = arsc.get_types(pkg)
    print(f"[{key}] arsc 资源类型 {len(types)}: {types}", flush=True)
    for i, t in enumerate(types, 1):
        getter = {
            "color": "get_color_resources",
            "dimen": "get_dimen_resources",
            "string": "get_string_resources",
            "public": "get_public_resources",
            "bool": "get_bool_resources",
            "integer": "get_integer_resources",
            "id": "get_id_resources",
        }.get(t)
        if not getter:
            continue
        try:
            raw = getattr(arsc, getter)(pkg)
        except Exception as e:
            print(f"[{key}]   {t}: getter ERR {e}", flush=True)
            continue
        if not raw:
            continue
        xml = to_xml(raw)
        if not xml:
            print(f"[{key}]   {t}: 解码失败", flush=True)
            continue
        p = os.path.join(out, f"{t}.xml")
        with open(p, "w", encoding="utf-8") as f:
            f.write(xml)
        print(f"[{key}]   [{i}/{len(types)}] {t}.xml  {len(xml)} 字符", flush=True)


def do_files(key, limit=0):
    base = os.path.join(ROOT, key, "base", "res")
    out = os.path.join(ROOT, key, "xml", "files")
    os.makedirs(out, exist_ok=True)
    files = []
    for root, _d, fs in os.walk(base):
        for f in fs:
            if f.endswith(".xml"):
                files.append(os.path.join(root, f))
    print(f"[{key}] res 下 xml 文件 {len(files)} 个", flush=True)
    ok = bad = 0
    for i, p in enumerate(files, 1):
        rel = os.path.relpath(p, base).replace("\\", "_")
        try:
            raw = open(p, "rb").read()
            # 有些 xml 其实是纯文本（少见），先试文本
            if raw[:1] == b"<":
                xml = raw.decode("utf-8", "replace")
            else:
                xml = to_xml(raw)
            if not xml:
                bad += 1
                continue
            with open(os.path.join(out, rel), "w", encoding="utf-8") as f:
                f.write(xml)
            ok += 1
        except Exception:
            bad += 1
        if i % 500 == 0:
            print(f"[{key}]   [{i}/{len(files)}] ok={ok} bad={bad}", flush=True)
        if limit and i >= limit:
            break
    print(f"[{key}] 完成 ok={ok} bad={bad} → {out}", flush=True)


if __name__ == "__main__":
    mode = sys.argv[1]
    keys = sys.argv[2:] or ["apple-music", "apple-classical"]
    for k in keys:
        try:
            if mode == "arsc":
                do_arsc(k)
            else:
                do_files(k)
        except Exception:
            traceback.print_exc()
    print("[done]", flush=True)
