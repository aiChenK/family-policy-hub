"""两种 HTTP 引擎共享的请求处理。"""
import base64
import json
import mimetypes
import os
import threading
import time
from email import policy
from email.parser import BytesParser

from . import ai_service, auth, config, storage
from .storage_ai import endpoint
from .storage_json import DataError

MAX_FILE = 30 * 1024 * 1024
MAX_TOTAL = 60 * 1024 * 1024
MAX_BODY = 82 * 1024 * 1024  # 兼容旧版 Base64 请求
UPLOADS = {'/api/attachments/upload', '/api/vehicles/parse-policy'}
UPLOAD_SLOTS = threading.BoundedSemaphore(2)
ORIGINS = [s.strip() for s in os.getenv('ALLOWED_ORIGINS', '').split(',') if s.strip()]
HEADERS = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
           'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'"}
_login_lock = threading.Lock()
_failures = {}


def login(payload, client):
    now = time.monotonic()
    with _login_lock:
        recent = [t for t in _failures.get(client, []) if now - t < 60]
        if len(recent) >= 5:
            raise DataError('尝试次数过多，请一分钟后重试', 429)
        if config.ACCESS_PASSWORD and payload.get('password') != config.ACCESS_PASSWORD:
            _failures[client] = recent + [now]
            raise DataError('访问密码错误，请重新输入', 401)
        _failures.pop(client, None)
    return {'status': 'ok', 'token': auth.generate_token()}


def get(path):
    name = path.removeprefix('/api/')
    if name in storage.TABLES or name == 'data':
        return storage.get_aggregated_data(None if name == 'data' else name)
    if name == 'queue-key':
        return storage.get_queue_key()
    if name == 'settings/ai':
        return storage.get_safe_ai_settings()
    if name == 'attachments/orphans':
        with storage.LOCK:
            return storage.scan_orphan_attachments()
    raise DataError('未找到接口', 404)


def post(path, content_type, raw, client):
    if path in UPLOADS:
        return _upload(path, content_type, raw)
    payload = _object(raw)
    if path == '/api/auth/login':
        return login(payload, client)
    name = path.removeprefix('/api/')
    if name in storage.TABLES and name != 'history':
        return storage.save_changes(payload, name)
    if name in ('data', 'data/changes'):
        return storage.save_changes(payload, restore=name == 'data')
    if name == 'payment-records/confirm':
        return storage.update_payment_confirmation(payload)
    if name == 'settings/ai':
        return storage.save_ai_settings(payload)
    if name == 'settings/ai/test':
        return ai_service.test_ai_connection(storage.resolve_settings(payload, testing=True))
    if name == 'attachments/orphans/clean':
        return storage.clean_orphan_attachments(payload.get('items'))
    if name == 'attachments/delete':
        # 旧页面移除草稿时会调用此端点，不能在这里执行物理删除。
        if not storage.get_attachment_path(payload.get('category'), payload.get('filename')):
            return {'status': 'not_found'}
        raise DataError('请在资料保存后使用附件清理功能核对原件', 409)
    raise DataError('未找到接口', 404)


def _invalid_number(value):
    raise ValueError('invalid number')


def _object(raw):
    try:
        payload = json.loads(raw.decode('utf-8'), parse_constant=_invalid_number)
    except (ValueError, RecursionError) as error:
        raise DataError('JSON 请求体损坏或不完整', 400) from error
    if not isinstance(payload, dict):
        raise DataError('请求必须是 JSON 对象')
    return payload


def _files(content_type, raw):
    files, fields = [], {}
    if content_type.lower().startswith('multipart/form-data'):
        header = f'Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n'.encode('latin1')
        message = BytesParser(policy=policy.default).parsebytes(header + raw)
        if message.defects or not message.is_multipart():
            raise DataError('文件传输不完整', 400)
        for part in message.iter_parts():
            field = part.get_param('name', header='content-disposition')
            filename = part.get_filename()
            body = part.get_payload(decode=True)
            if part.defects or body is None:
                raise DataError('文件分段无效', 400)
            if filename:
                files.append((filename, body))
            elif field:
                fields[field] = body.decode('utf-8')
    else:
        fields = _object(raw)
        entries = fields.get('files', [fields])
        if not isinstance(entries, list):
            raise DataError('files 必须是数组')
        for item in entries:
            if not isinstance(item, dict) or not isinstance(item.get('contentBase64'), str):
                raise DataError('缺少附件内容')
            try:
                body = base64.b64decode(item['contentBase64'].split(',')[-1], validate=True)
            except ValueError as error:
                raise DataError('附件编码无效', 400) from error
            files.append((item.get('filename', 'policy.pdf'), body))
    if not files:
        raise DataError('请上传文件')
    if len(files) > 8 or sum(len(b) for _, b in files) > MAX_TOTAL:
        raise DataError('单次最多 8 个文件，合计不超过 60 MB', 413)
    for filename, body in files:
        if not body or not isinstance(filename, str):
            raise DataError('文件名或内容无效')
        if len(body) > MAX_FILE:
            raise DataError('单个文件不能超过 30 MB', 413)
        if media_type(filename, body[:16]) == 'application/octet-stream':
            raise DataError('文件内容与格式不符，仅支持 PDF、JPEG、PNG、GIF、WebP', 415)
    return fields, files


def media_type(filename, signature):
    mime = mimetypes.guess_type(filename)[0]
    prefixes = {'application/pdf': (b'%PDF-',), 'image/jpeg': (b'\xff\xd8\xff',),
                'image/png': (b'\x89PNG\r\n\x1a\n',), 'image/gif': (b'GIF87a', b'GIF89a')}
    if mime in prefixes and signature.startswith(prefixes[mime]):
        return mime
    if mime == 'image/webp' and signature.startswith(b'RIFF') and signature[8:12] == b'WEBP':
        return mime
    return 'application/octet-stream'


def attachment_type(path):
    with open(path, 'rb') as file:
        return media_type(path, file.read(16))


def _upload(path, content_type, raw):
    fields, files = _files(content_type, raw)
    if path == '/api/attachments/upload':
        if len(files) != 1:
            raise DataError('请逐个上传附件')
        attachment = storage.save_attachment_bytes(fields.get('category'), *files[0], subfolder=fields.get('subfolder'))
        return {'status': 'ok', 'attachment': attachment}
    settings = storage.load_ai_settings()
    if not settings.get('enabled'):
        raise DataError('请先启用 AI 识单')
    endpoint(settings['baseUrl'])
    try:
        result = ai_service.parse_policy_files(files, settings)
    except (OSError, RuntimeError, ValueError, TypeError, KeyError, AttributeError, IndexError) as error:
        print(f'[AI] 识单失败 {type(error).__name__}')
        raise DataError('识单失败，请检查服务配置、文件和模型响应', 502) from error
    folder = f"{fields.get('plateNo') or result.get('plateNo') or 'vehicles'}/{result.get('year') or time.localtime().tm_year}"
    attachments, failed = [], []
    for index, (filename, body) in enumerate(files):
        try:
            attachments.append(storage.save_attachment_bytes('vehicle', filename, body, subfolder=folder))
        except OSError as error:
            print(f'[AI] 归档失败 {type(error).__name__}')
            failed.append({'index': index, 'reason': '写入失败，请检查磁盘空间及权限'})
    return {'status': 'partial' if failed else 'ok', 'policyData': result, 'attachments': attachments,
            'failed': failed, 'subfolder': folder}


def error_body(message):
    return {'error': message, 'detail': message, 'message': message}
