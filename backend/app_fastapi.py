"""FastAPI 适配器。阻塞文件和模型调用在线程池执行。"""
import os
from . import api, auth, config, storage, utils


def create_fastapi_app():
    from fastapi import FastAPI, Request, Response, Depends, HTTPException
    from fastapi.responses import HTMLResponse, JSONResponse, FileResponse
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.middleware.gzip import GZipMiddleware
    from fastapi.staticfiles import StaticFiles
    from starlette.concurrency import run_in_threadpool

    app = FastAPI(title="家庭保险管理系统 API", version="2.0.0")
    app.add_middleware(GZipMiddleware, minimum_size=1000)
    app.add_middleware(CORSMiddleware, allow_origins=api.ORIGINS,
                       allow_methods=['GET', 'POST', 'HEAD'], allow_headers=['Authorization', 'Content-Type'])

    @app.middleware('http')
    async def headers(request, call_next):
        response = await call_next(request)
        for key, value in api.HEADERS.items():
            if key != 'Cache-Control' or request.url.path.startswith('/api/'):
                response.headers[key] = value
        return response

    @app.exception_handler(api.DataError)
    async def data_error(request, exc):
        return JSONResponse(api.error_body(str(exc)), status_code=exc.status)

    @app.exception_handler(OSError)
    @app.exception_handler(ValueError)
    async def storage_error(request, exc):
        print(f'[API] {type(exc).__name__}')
        return JSONResponse(api.error_body('存储或数据异常，请重新读取并核对备份'), status_code=503)

    def authorized(request: Request):
        return auth.verify_token(auth.extract_bearer_token(request.headers.get('Authorization', '')))

    def check_auth(request: Request):
        if not authorized(request):
            raise api.DataError('未授权或凭据已过期', 401)

    @app.get('/api/auth/status')
    async def auth_status(request: Request):
        return {'auth_required': bool(config.ACCESS_PASSWORD), 'authenticated': authorized(request)}

    def read(request: Request, _=Depends(check_auth)):
        return api.get(request.url.path)

    async def write(request: Request):
        path = request.url.path
        if path != '/api/auth/login':
            check_auth(request)
        limited = path in api.UPLOADS or path == '/api/settings/ai/test'
        if limited and not api.UPLOAD_SLOTS.acquire(blocking=False):
            raise api.DataError('上传或识单繁忙，请稍后再试', 429)
        try:
            body = bytearray()
            async for chunk in request.stream():
                if len(body) + len(chunk) > api.MAX_BODY:
                    raise api.DataError('请求过大', 413)
                body.extend(chunk)
            client = request.client.host if request.client else 'local'
            return await run_in_threadpool(api.post, path, request.headers.get('content-type', ''), body, client)
        finally:
            if limited:
                api.UPLOAD_SLOTS.release()

    for name in [*storage.TABLES, 'data', 'queue-key', 'settings/ai', 'attachments/orphans']:
        app.add_api_route('/api/' + name, read, methods=['GET'])
    for name in [*storage.TABLES, 'data', 'data/changes', 'auth/login', 'payment-records/confirm',
                 'attachments/upload', 'attachments/orphans/clean', 'attachments/delete',
                 'settings/ai', 'settings/ai/test', 'vehicles/parse-policy']:
        if name != 'history':
            app.add_api_route('/api/' + name, write, methods=['POST'])

    @app.get('/api/attachments/{category}/{filename:path}')
    def attachment(category: str, filename: str, download: int = 0, name: str = '', _=Depends(check_auth)):
        path = storage.get_attachment_path(category, filename)
        if not path:
            raise HTTPException(status_code=404, detail='附件不存在或已被移除')
        mime = api.attachment_type(path)
        if download or mime == 'application/octet-stream':
            return FileResponse(path, media_type=mime, filename=storage.resolve_download_filename(path, name))
        return FileResponse(path, media_type=mime)

    @app.get('/favicon.ico')
    async def favicon():
        return Response(content=utils.FAVICON_SVG, media_type='image/svg+xml')

    if os.path.isfile(os.path.join(config.DIST_DIR, 'index.html')):
        app.mount('/', StaticFiles(directory=config.DIST_DIR, html=True), name='frontend')
    else:
        @app.get('/')
        async def index():
            return HTMLResponse('<h3>请先运行 make build 或使用 make dev</h3>', status_code=503)

    return app
