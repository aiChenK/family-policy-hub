# -*- coding: utf-8 -*-
"""
家庭保险资产管理系统 - 数据备份快照查看与安全恢复工具
用法:
  python3 backend/restore.py list [module]      # 列出可用备份快照 (module 可选: policies, vehicles, etc.)
  python3 backend/restore.py restore <filename>  # 恢复指定快照 (恢复前会自动对当前状态创建安全快照)
"""

import os
import sys
import glob
import json
import datetime

# 确保能正常加载 config
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(BACKEND_DIR, '..'))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from backend import config, storage_json


def format_size(size_bytes: int) -> str:
    if size_bytes < 1024:
        return f"{size_bytes} B"
    elif size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f} KB"
    return f"{size_bytes / (1024 * 1024):.2f} MB"


def list_backups(module_filter: str = "") -> list:
    """列出所有或指定模块的备份快照"""
    pattern = os.path.join(config.BACKUP_DIR, "*.bak")
    files = sorted(glob.glob(pattern), key=os.path.getmtime, reverse=True)
    
    backups = []
    for f in files:
        bname = os.path.basename(f)
        target_name = bname.split('.json.')[0] + '.json' if '.json.' in bname else ''
        if module_filter and module_filter.lower() not in bname.lower():
            continue
        mtime = datetime.datetime.fromtimestamp(os.path.getmtime(f)).strftime('%Y-%m-%d %H:%M:%S')
        backups.append({
            "filename": bname,
            "filepath": f,
            "target": target_name,
            "size": format_size(os.path.getsize(f)),
            "mtime": mtime
        })
    return backups


def show_list(module_filter: str = "") -> None:
    backups = list_backups(module_filter)
    if not backups:
        print("\n📭 暂无符合条件的备份快照文件。")
        return

    print("\n" + "=" * 80)
    print(f"{'目标数据文件':<24} {'快照生成时间':<20} {'大小':<10} {'快照文件名'}")
    print("-" * 80)
    for b in backups:
        print(f"{b['target']:<24} {b['mtime']:<20} {b['size']:<10} {b['filename']}")
    print("=" * 80)
    print(f"提示: 使用 python3 backend/restore.py restore <快照文件名> 即可安全恢复。\n")


def restore_backup(backup_identifier: str) -> None:
    """按文件名恢复指定备份"""
    backups = list_backups()
    if backup_identifier.isdigit():
        raise SystemExit("序号会随筛选和新增快照变化，请改用列表中的完整文件名。")
    matched = next((b for b in backups if b['filename'] == backup_identifier), None)
    if not matched:
        raise SystemExit("找不到该快照，请核对完整文件名。")
    target_name = matched['target']
    target_path = os.path.join(config.DATA_DIR, target_name)
    print(f"来源 {matched['filename']} → {target_name}")
    if target_path == config.LEGACY_FILE:
        print("注意：整库恢复将替换全部业务分表，附件文件不变。")
        if not sys.stdin.isatty() or input("请确认已停止服务，输入 RESTORE 继续：") != "RESTORE":
            raise SystemExit("已取消整库恢复。")
    try:
        with open(matched['filepath'], encoding='utf-8') as f:
            value = json.load(f)
        storage_json.restore_snapshot(target_path, value)
    except (OSError, ValueError, storage_json.DataError) as exc:
        raise SystemExit(f"恢复失败，请核对快照及存储状态。{exc}") from exc

    print(f"\n✅ 成功恢复数据快照！")
    print(f"   源快照: {matched['filename']}")
    print(f"   已还原至: {target_path}")
    print(f"   生效时间: {matched['mtime']}\n")


def main():
    args = sys.argv[1:]
    if not args or args[0] in ('-h', '--help', 'help'):
        print(__doc__)
        return

    action = args[0].lower()
    if action == 'list':
        module = args[1] if len(args) > 1 else ""
        show_list(module)
    elif action == 'restore':
        if len(args) < 2:
            print("❌ 请指定要恢复的备份完整快照文件名！")
            return
        restore_backup(args[1])
    else:
        print(f"❌ 未知命令: {action}。支持的命令: list, restore")


if __name__ == '__main__':
    main()
