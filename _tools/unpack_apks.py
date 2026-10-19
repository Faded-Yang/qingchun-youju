"""解包 .apks（split APK bundle）→ 取出可分析的设计资源。

.apks 就是一个 zip，里面是 base.apk + 各 split（按 ABI / 密度 / 语言切分）。
base.apk 本身也是 zip，里面装 res/、assets/、resources.arsc、AndroidManifest.xml。

纯图片（png/webp/jpg）和字体（ttf/otf）可以直接从 zip 里取；
resources.arsc 和 res/**/*.xml 是二进制格式，需要 androguard 解析（见 parse_res.py）。

用法: python unpack_apks.py
输出: _research/apk/<名字>/{base, res, assets, ...}
"""
import os
import shutil
import sys
import zipfile

SRC = r"C:\Users\95959\Downloads\Mobile Devices"
DST = r"C:\Users\95959\WeChatProjects\_research\apk"
TARGETS = {
    "apple-music": "Apple Music_6.5.3.apks",
    "apple-classical": "古典乐_4.0.apks",
}


def human(n):
    for u in ("B", "KB", "MB", "GB"):
        if n < 1024:
            return f"{n:.1f}{u}"
        n /= 1024
    return f"{n:.1f}TB"


def main():
    os.makedirs(DST, exist_ok=True)
    free = shutil.disk_usage(DST).free
    print(f"[info] 目标目录可用空间 {human(free)}", flush=True)

    for name, fn in TARGETS.items():
        src = os.path.join(SRC, fn)
        if not os.path.exists(src):
            print(f"[skip] 找不到 {src}", flush=True)
            continue

        stage = os.path.join(DST, name)
        if os.path.exists(stage):
            print(f"[{name}] 已存在，跳过", flush=True)
            continue

        # ---- 1. 解开 .apks 外层 ----
        print(f"[{name}] 解开 .apks …", flush=True)
        os.makedirs(stage, exist_ok=True)
        with zipfile.ZipFile(src) as z:
            names = z.namelist()
            apks = [n for n in names if n.lower().endswith(".apk")]
            print(f"[{name}]   内含 {len(names)} 个条目，其中 {len(apks)} 个 apk：{apks}", flush=True)
            z.extractall(stage)

        # ---- 2. 解 base.apk ----
        base = os.path.join(stage, "base.apk")
        if not os.path.exists(base):
            cand = [f for f in os.listdir(stage) if f.lower().endswith(".apk") and "base" in f.lower()]
            base = os.path.join(stage, cand[0]) if cand else None
        if not base:
            print(f"[{name}] !! 没找到 base.apk", flush=True)
            continue

        out = os.path.join(stage, "base")
        os.makedirs(out, exist_ok=True)
        total = 0
        with zipfile.ZipFile(base) as z:
            infos = z.infolist()
            for i, info in enumerate(infos, 1):
                if info.is_dir():
                    continue
                # 只留设计相关的：资源、清单、资源表、assets
                keep = (
                    info.filename.startswith("res/")
                    or info.filename.startswith("assets/")
                    or info.filename in ("resources.arsc", "AndroidManifest.xml")
                )
                if not keep:
                    continue
                z.extract(info, out)
                total += info.file_size
                if i % 2000 == 0:
                    print(f"[{name}]   … {i}/{len(infos)}", flush=True)

        # 统计
        counts = {}
        for root, _dirs, files in os.walk(out):
            for f in files:
                counts[os.path.splitext(f)[1].lower()] = counts.get(os.path.splitext(f)[1].lower(), 0) + 1
        top = sorted(counts.items(), key=lambda kv: -kv[1])[:12]
        print(f"[{name}] 完成：{human(total)}，扩展名分布 {top}", flush=True)

    print("[done]", flush=True)


if __name__ == "__main__":
    main()
