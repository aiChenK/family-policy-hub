# -*- coding: utf-8 -*-
"""
Python 标准库平滑降级引擎
零第三方依赖的高可用多线程 HTTP 处理器
"""

import os
import json
import shutil
from urllib.parse import urlparse, parse_qs, unquote, quote
from http.server import SimpleHTTPRequestHandler
from . import api, config, auth, storage, utils


class StandardHandler(SimpleHTTPRequestHandler):
    """基于标准库的请求处理器，全面实现与 FastAPI 兼容的路由与鉴权"""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=config.DIST_DIR, **kwargs)

    def end_headers(self):
        for k, v in api.HEADERS.items():
            self.send_header(k, v)
        origin = self.headers.get('Origin')
        if origin in api.ORIGINS:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
        super().end_headers()

    def send_json(self, status_code: int, data: dict) -> None:
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status_code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.end_headers()
        self.wfile.write(body)

    def check_authorized(self) -> bool:
        if not config.ACCESS_PASSWORD:
            return True
        auth_header = self.headers.get('Authorization', '')
        token = auth.extract_bearer_token(auth_header)
        return auth.verify_token(token)

    def do_OPTIONS(self) -> None:
        self.send_response(200)
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, HEAD')
        self.end_headers()

    def _serve_attachment(self, path: str, query: str, send_body: bool = True) -> None:
        """统一处理附件预览 (inline) 与下载 (attachment) 请求"""
        if not self.check_authorized():
            if send_body:
                self.send_json(401, {"error": "未授权访问或登录已过期"})
            else:
                self.send_response(401)
                self.end_headers()
            return
        parts = path.split('/')
        if len(parts) >= 5:
            cat = parts[3]
            fname = unquote('/'.join(parts[4:]))
            fpath = storage.get_attachment_path(cat, fname)
            if fpath and os.path.exists(fpath):
                mime_type = api.attachment_type(fpath)
                params = parse_qs(query or '')
                is_download = mime_type == 'application/octet-stream' or params.get('download', ['0'])[0] in ('1', 'true', 'yes')
                req_name = params.get('name', [''])[0]
                disp_type = 'attachment' if is_download else 'inline'
                disp_name = storage.resolve_download_filename(fpath, req_name) if is_download else os.path.basename(fpath)
                encoded_name = quote(disp_name)

                self.send_response(200)
                self.send_header('Content-Type', mime_type)
                self.send_header('Content-Length', str(os.path.getsize(fpath)))
                self.send_header('Content-Disposition', f"{disp_type}; filename*=UTF-8''{encoded_name}")
                self.end_headers()
                if send_body:
                    with open(fpath, 'rb') as file:
                        shutil.copyfileobj(file, self.wfile)
                return
        if send_body:
            self.send_json(404, {"error": "附件不存在"})
        else:
            self.send_response(404)
            self.end_headers()

    def do_HEAD(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.strip()
        query = parsed.query.strip()
        if path.startswith('/api/attachments/'):
            self._serve_attachment(path, query, send_body=False)
            return
        return super().do_HEAD()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.strip()
        query = parsed.query.strip()

        if path == '/favicon.ico':
            self.send_response(200)
            self.send_header('Content-Type', 'image/svg+xml')
            self.send_header('Content-Length', str(len(utils.FAVICON_SVG)))
            self.end_headers()
            self.wfile.write(utils.FAVICON_SVG)
            return

        if path.startswith('/.well-known/'):
            self.send_json(404, {"error": "not found"})
            return

        # 严格禁止外部直接静态读取数据目录、隐藏配置与敏感后端源码
        if path.startswith(('/.', '/backend', '/data')) or path in ('/.env', '/config.py', '/storage.py', '/main.py'):
            self.send_json(403, {"error": "禁止直接访问敏感文件与数据存储目录"})
            return

        if path == '/api/auth/status':
            auth_header = self.headers.get('Authorization', '')
            token = auth.extract_bearer_token(auth_header)
            is_authed = auth.verify_token(token)
            self.send_json(200, {
                "auth_required": bool(config.ACCESS_PASSWORD),
                "authenticated": is_authed
            })
            return

        # 保护 API 路由
        if path.startswith('/api/'):
            if not self.check_authorized():
                self.send_json(401, {"error": "未授权访问或登录已过期"})
                return

            if path.startswith('/api/attachments/') and path != '/api/attachments/orphans':
                self._serve_attachment(path, query)
            else:
                self._respond(api.get, path)
            return

        if not os.path.isfile(os.path.join(config.DIST_DIR, 'index.html')):
            self.send_json(503, {'error': '请先运行 make build 或使用 make dev'})
            return
        return super().do_GET()

    def _respond(self, handler, *args):
        try:
            result = handler(*args)
        except api.DataError as exc:
            self.send_json(exc.status, api.error_body(str(exc)))
        except (OSError, ValueError) as exc:
            print(f'[API] {type(exc).__name__}')
            self.send_json(503, api.error_body('存储或数据异常，请重新读取并核对备份'))
        else:
            self.send_json(200, result)

    def do_POST(self):
        path = urlparse(self.path).path
        if path != '/api/auth/login' and not self.check_authorized():
            self.send_json(401, api.error_body('未授权或凭据已过期'))
            return
        size = self.headers.get('Content-Length', '0')
        if not size.isdecimal() or len(size) > 10:
            self.send_json(400, api.error_body('请求长度无效'))
            return
        length = int(size)
        if length > api.MAX_BODY:
            self.send_json(413, api.error_body('请求过大'))
            return
        limited = path in api.UPLOADS or path == '/api/settings/ai/test'
        if limited and not api.UPLOAD_SLOTS.acquire(blocking=False):
            self.send_json(429, api.error_body('上传或识单繁忙，请稍后再试'))
            return
        try:
            raw = bytearray()
            while len(raw) < length:
                chunk = self.rfile.read(min(65536, length - len(raw)))
                if not chunk:
                    self.send_json(400, api.error_body('请求体不完整'))
                    return
                raw.extend(chunk)
            self._respond(api.post, path, self.headers.get('Content-Type', ''), raw, self.client_address[0])
        finally:
            if limited:
                api.UPLOAD_SLOTS.release()

    def log_request(self, code='-', size='-'):
        if self.path.startswith('/api/'):
            route = '/api/attachments' if self.path.startswith('/api/attachments/') else '/api'
            print(f'[{self.log_date_time_string()}] {self.command} {route} {code}')

    def log_message(self, format, *args):
        # 默认实现会打印包含附件路径和查询参数的原始请求行。
        return
