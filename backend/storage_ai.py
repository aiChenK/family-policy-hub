# -*- coding: utf-8 -*-
"""
数据存储层 - AI 识单引擎配置与密钥持久化管理：
支持 BaseURL、API Key、模型名称安全存取、脱敏回传与原子写入
"""

import os
import json
import datetime
from . import config
from urllib.parse import urlsplit
from .storage_json import DataError, atomic_save_json

DEFAULT_AI_SETTINGS = {
    "enabled": False,
    "baseUrl": "",
    "apiKey": "",
    "model": "",
    "timeout": 60,
    "updatedAt": ""
}


def mask_api_key(key: str) -> str:
    """对 API Key 进行脱敏保护处理"""
    if not key:
        return ""
    key = str(key).strip()
    if len(key) <= 8:
        return "****"
    return f"{key[:3]}****{key[-4:]}"


def load_ai_settings() -> dict:
    """加载底层真实的完整 AI 配置（含真实 API Key）"""
    settings = dict(DEFAULT_AI_SETTINGS)
    
    # 优先从数据文件读取
    if os.path.exists(config.AI_SETTINGS_FILE):
        try:
            with open(config.AI_SETTINGS_FILE, 'r', encoding='utf-8') as f:
                data = json.load(f)
                if isinstance(data, dict):
                    settings.update(data)
                    return settings
            raise DataError('AI 配置文件格式错误', 503)
        except (OSError, ValueError) as exc:
            raise DataError('无法读取 AI 配置文件', 503) from exc

    # 若数据文件尚未创建，尝试回退读取环境变量预设
    env_key = os.environ.get('AI_API_KEY', '').strip()
    env_base = os.environ.get('AI_BASE_URL', '').strip()
    env_model = os.environ.get('AI_MODEL', '').strip()
    if env_key:
        settings["apiKey"] = env_key
        settings["enabled"] = True
    if env_base:
        settings["baseUrl"] = env_base
    if env_model:
        settings["model"] = env_model

    return settings


def get_safe_ai_settings() -> dict:
    """获取脱敏的 AI 配置供前端展示与状态查询"""
    real = load_ai_settings()
    has_key = bool(real.get("apiKey", "").strip())
    masked_key = mask_api_key(real.get("apiKey", ""))
    
    is_configured = bool(
        real.get("enabled", False) and
        has_key and
        real.get("baseUrl", "").strip() and
        real.get("model", "").strip()
    )

    return {
        "enabled": bool(real.get("enabled", False)),
        "baseUrl": real.get("baseUrl", ""),
        "apiKey": masked_key,
        "apiKeyMasked": masked_key,
        "hasApiKey": has_key,
        "isConfigured": is_configured,
        "model": real.get("model", ""),
        "timeout": int(real.get("timeout", 60)),
        "updatedAt": real.get("updatedAt", "")
    }


def endpoint(url):
    try:
        parsed = urlsplit(url)
        port = parsed.port or (443 if parsed.scheme == 'https' else 80)
    except ValueError as error:
        raise DataError('识单地址无效') from error
    if (not parsed.hostname or parsed.scheme not in ('http', 'https') or parsed.username is not None
            or parsed.query or parsed.fragment or chr(92) in url or any(c.isspace() for c in url)):
        raise DataError('请填写完整的 HTTP 或 HTTPS 服务地址，不要包含凭据或查询参数')
    return parsed.scheme, parsed.hostname, port, parsed.path.rstrip('/')


def resolve_settings(payload, testing=False):
    current = load_ai_settings()
    if any(not isinstance(payload.get(k, ''), str) for k in ('apiKey', 'baseUrl', 'model')):
        raise DataError('识单配置格式错误')
    url = payload.get('baseUrl', '').strip().rstrip('/')
    key = payload.get('apiKey', '').strip()
    model = payload.get('model', '').strip()
    enabled = payload.get('enabled', False)
    timeout = payload.get('timeout', 60)
    if type(enabled) is not bool or type(timeout) is not int or not 1 <= timeout <= 300:
        raise DataError('请检查启用状态及超时时间（1 到 300 秒）')
    address = endpoint(url) if url else None
    previous = current.get('apiKey', '').strip()
    if payload.get('clearKey') is True and not testing:
        key = ''
    elif '****' in key or (previous and not key):
        if not previous or key != mask_api_key(previous) or not address or address != endpoint(current['baseUrl']):
            raise DataError('切换服务地址请重新输入密钥。清除密钥需关闭识单并明确确认')
        key = previous
    if (testing or enabled) and not (url and key and model):
        raise DataError('请填写识单地址、密钥和模型')
    return {'enabled': enabled, 'baseUrl': url, 'apiKey': key, 'model': model,
            'timeout': timeout, 'updatedAt': datetime.datetime.now().isoformat()}


def save_ai_settings(payload):
    atomic_save_json(config.AI_SETTINGS_FILE, resolve_settings(payload))
    return get_safe_ai_settings()
