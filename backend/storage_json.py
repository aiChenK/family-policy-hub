"""单进程 JSON 存储。分表与聚合冷备使用同一个可继续完成的提交批次。"""
import datetime
import glob
import hashlib
import json
import os
import secrets
import shutil
import tempfile
import threading
from copy import deepcopy
from pathlib import Path

from . import config

LOCK = threading.RLock()


class DataError(Exception):
    def __init__(self, message, status=422):
        super().__init__(message)
        self.status = status


DEFAULT_INSURANCE_PHONES = {
    "defaultPhone": "",
    "phones": [
        {"id": "phone_1", "name": "中国平安", "keyword": "平安", "phone": "95511", "notes": "全国统一客服与理赔报案（产险/寿险/健康险）"},
        {"id": "phone_2", "name": "中国人保", "keyword": "人保", "phone": "95518", "notes": "PICC 中国人保全国客服热线"},
        {"id": "phone_3", "name": "中国人寿", "keyword": "人寿", "phone": "95519", "notes": "中国人寿全国统一客户服务专线"},
        {"id": "phone_4", "name": "中国太保", "keyword": "太保", "phone": "95500", "notes": "太平洋人寿/财险全国统一热线"},
        {"id": "phone_5", "name": "华夏保险", "keyword": "华夏", "phone": "95300", "notes": "华夏人寿全国客户服务热线"},
        {"id": "phone_6", "name": "众安保险", "keyword": "众安", "phone": "1010-9955", "notes": "众安互联网财险全国客服专线"},
        {"id": "phone_7", "name": "大都会人寿", "keyword": "大都会", "phone": "400-818-8168", "notes": "中美联泰大都会人寿全国热线"},
        {"id": "phone_8", "name": "绍兴市民保/人社", "keyword": "绍兴政府", "phone": "12333", "notes": "绍兴市民保 / 全国人社政务服务便民热线"},
        {"id": "phone_9", "name": "中华联合保险", "keyword": "中华", "phone": "95585", "notes": "中华财险/人寿全国客户服务电话"},
        {"id": "phone_10", "name": "中国大地保险", "keyword": "大地", "phone": "95590", "notes": "大地财险客户服务及报案专线"},
        {"id": "phone_11", "name": "阳光保险", "keyword": "阳光", "phone": "95510", "notes": "阳光财险/人寿客户服务电话"},
        {"id": "phone_12", "name": "中国太平", "keyword": "太平", "phone": "95589", "notes": "太平人寿/财险全国客户服务热线"}
    ]
}


TABLES = {
    'policies': (config.POLICIES_FILE, ('policies', 'members', 'familyMembers', 'memberSummary')),
    'vehicles': (config.VEHICLES_FILE, ('vehicles',)),
    'companies': (config.COMPANIES_FILE, ('companies',)),
    'history': (config.HISTORY_FILE, ('historicalPayments',)),
    'payment-records': (config.PAYMENT_RECORDS_FILE, ('paymentRecords',)),
    'insurance-phones': (config.INSURANCE_PHONES_FILE, ('insurancePhones',)),
}
DEFAULTS = {
    'policies': [], 'members': [], 'familyMembers': [], 'memberSummary': {},
    'historicalPayments': [], 'vehicles': [], 'companies': [],
    'paymentRecords': {'confirmations': {}, 'archiveRecords': []},
    'insurancePhones': DEFAULT_INSURANCE_PHONES,
}
STATE = os.path.join(config.DATA_DIR, '.dataset.json')
JOURNAL = os.path.join(config.DATA_DIR, '.pending.json')


def _read(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def _stage(path, data):
    with tempfile.NamedTemporaryFile(mode='w', dir=os.path.dirname(path), delete=False,
                                     prefix='.write-', encoding='utf-8') as tmp:
        try:
            json.dump(data, tmp, ensure_ascii=False, indent=2, allow_nan=False)
            tmp.flush()
            os.fsync(tmp.fileno())
        except (OSError, ValueError, TypeError):
            tmp.close()
            os.unlink(tmp.name)
            raise
        return tmp.name


def backup(path, prefix=''):
    stamp = datetime.datetime.now().strftime('%Y%m%d_%H%M%S_%f')
    name = f'{os.path.basename(path)}.{prefix}{stamp}_{secrets.token_hex(4)}.bak'
    target = os.path.join(config.BACKUP_DIR, name)
    with open(path, 'rb') as src, open(target, 'xb') as dest:
        os.chmod(target, 0o600)
        shutil.copyfileobj(src, dest)
    return name


def _rotate(path, limit):
    pattern = os.path.join(config.BACKUP_DIR, os.path.basename(path) + '.[0-9]*.bak')
    for old in sorted(glob.glob(pattern), key=os.path.getmtime)[:-limit]:
        os.remove(old)


def atomic_save_json(filepath, data, max_backups=10):
    with LOCK:
        if os.path.exists(filepath):
            if _content(_read(filepath)) == _content(data):
                return
            backup(filepath)
            _rotate(filepath, max_backups)
        os.replace(_stage(filepath, data), filepath)


def _content(row):
    if isinstance(row, dict):
        return {k: v for k, v in row.items() if k != 'updatedAt'}
    return row


def _finish_batch():
    # 只有所有临时文件就绪后才发布清单。崩溃后已替换的目标按散列核对。
    if not os.path.exists(JOURNAL):
        return
    targets = {os.path.basename(p): p for p in [config.LEGACY_FILE, STATE, *(v[0] for v in TABLES.values())]}
    for name, (temp, digest) in _read(JOURNAL).items():
        path = targets[name]
        pending = Path(config.DATA_DIR, os.path.basename(temp))
        source = pending if pending.exists() else Path(path)
        if hashlib.sha256(source.read_bytes()).hexdigest() != digest:
            raise DataError('有未完成的存储批次，请停止写入并核对快照', 503)
        if pending.exists():
            os.replace(pending, path)
    os.remove(JOURNAL)


def _commit(files, restoring=False):
    staged = {}
    try:
        for path, value in files.items():
            tmp = _stage(path, value)
            staged[os.path.basename(path)] = (os.path.basename(tmp), hashlib.sha256(Path(tmp).read_bytes()).hexdigest())
            if path != STATE and os.path.exists(path):
                backup(path, 'pre_restore_' if restoring else '')
                _rotate(path, 5 if path == config.LEGACY_FILE else 10)
        os.replace(_stage(JOURNAL, staged), JOURNAL)
    except (OSError, ValueError, TypeError):
        for tmp, _ in staged.values():
            Path(config.DATA_DIR, tmp).unlink(missing_ok=True)
        raise
    _finish_batch()


def _table(name, data):
    if name == 'history':
        rows = data['historicalPayments']
        return {'count': len(rows), 'payments': rows}
    if name in ('payment-records', 'insurance-phones'):
        return _content(data[TABLES[name][1][0]])
    return {k: data[k] for k in TABLES[name][1]}


def from_table(name, obj):
    if not isinstance(obj, dict):
        raise DataError(f'{name} 必须是对象')
    if name == 'history':
        return {'historicalPayments': obj.get('payments')}
    if name in ('payment-records', 'insurance-phones'):
        return {TABLES[name][1][0]: _content(obj)}
    return {k: obj[k] for k in TABLES[name][1] if k in obj}


def _version(name, data):
    raw = json.dumps(_table(name, data), sort_keys=True, ensure_ascii=False, allow_nan=False)
    return hashlib.sha256(raw.encode()).hexdigest()


def _records(rows, field, require_id=True):
    if not isinstance(rows, list):
        raise DataError(f'{field} 必须是数组')
    ids = set()
    for row in rows:
        if not isinstance(row, dict):
            raise DataError(f'{field} 记录必须是对象')
        key = row.get('id')
        if require_id or key is not None:
            if type(key) not in (str, int) or not str(key).strip() or str(key) in ids:
                raise DataError(f'{field} 存在缺失或重复的 ID')
            ids.add(str(key))
        for k in ('name', 'member', 'startDate', 'endDate', 'stopDate', 'coverageDates', 'paymentMonthDay',
                  'paymentFrequency', 'companyName', 'company', 'plateNo', 'paymentDate'):
            if row.get(k) is not None and not isinstance(row[k], str):
                raise DataError(f'{field} 的 {k} 应为文本')
        if field == 'policies':
            if 'insuredMembers' in row and (not isinstance(row['insuredMembers'], list) or
                                            any(not isinstance(m, str) for m in row['insuredMembers'])):
                raise DataError('参保成员列表无效')
            years = row.get('paymentYears')
            if require_id and years is not None and (not str(years).isascii() or not str(years).isdigit() or not 1 <= int(years) <= 100):
                raise DataError('缴费年限无效')
            history = row.get('frequencyHistory', [])
            if not isinstance(history, list) or any(not isinstance(h, dict) or type(h.get('before')) is not int
                                                    for h in history):
                raise DataError('历史缴费频次无效')
        if 'attachments' in row:
            atts = row['attachments']
            if not isinstance(atts, list) or any(not isinstance(a, dict) or
                    not isinstance(a.get('storedName') or a.get('url'), str) for a in atts):
                raise DataError('附件列表无效')
        if field == 'vehicles' and 'insuranceRecords' in row:
            _records(row['insuranceRecords'], 'insuranceRecords', require_id)


def _check_record(record):
    if not isinstance(record, dict) or any(record.get(k) is not None and type(record[k]) is not bool
                                           for k in ('paid', 'skipped', 'deleted')):
        raise DataError('缴费确认格式错误')
    if record.get('paidAmount') not in (None, '') and type(record['paidAmount']) not in (int, float):
        raise DataError('实缴金额必须是数字')


def validate(data, names, *, legacy=False):
    for name in names:
        for key in TABLES[name][1]:
            value = data.get(key)
            if not isinstance(value, type(DEFAULTS[key])):
                raise DataError(f'缺少 {key} 或类型错误')
            if key == 'members':
                if any(not isinstance(m, str) for m in value):
                    raise DataError('成员名称必须是文本')
            elif isinstance(value, list):
                _records(value, key, not legacy and key != 'historicalPayments')
            elif key == 'paymentRecords':
                if not isinstance(value.get('confirmations'), dict):
                    raise DataError('缺少缴费确认表')
                for rec in value['confirmations'].values():
                    if legacy and isinstance(rec, dict):
                        continue
                    _check_record(rec)
                _records(value.get('archiveRecords'), 'archiveRecords', not legacy)
            elif key == 'insurancePhones':
                _records(value.get('phones'), 'phones', False)


def _snapshot():
    _finish_batch()
    data = deepcopy(DEFAULTS)
    issues = []
    legacy = {}
    if os.path.exists(config.LEGACY_FILE):
        try:
            legacy = _read(config.LEGACY_FILE)
            if not isinstance(legacy, dict) or not isinstance(legacy.get('policies'), list):
                raise DataError('冷备结构错误')
        except (ValueError, OSError, DataError):
            issues.append('insurance_data.json')
            legacy = {}
    state = _read(STATE) if os.path.exists(STATE) else None
    for name, (path, keys) in TABLES.items():
        if os.path.exists(path):
            try:
                obj = _read(path)
                values = from_table(name, obj)
                if keys[0] not in values:
                    raise DataError('缺少主字段')
                # 早期保单分表没有档案字段。保留已有冷备值，新版分表缺字段时只读。
                missing = set(keys) - values.keys()
                if missing and state and state.get('complete'):
                    raise DataError('分表字段缺失')
                values.update({k: legacy[k] for k in missing if k in legacy})
                validate({**data, **values}, [name], legacy=True)
                data.update(values)
                if name == 'policies':
                    data['updatedAt'] = obj.get('updatedAt', '')
                continue
            except (ValueError, OSError, DataError):
                issues.append(os.path.basename(path))
        elif state and name in state['tables']:
            issues.append(os.path.basename(path))
        data.update({k: legacy[k] for k in keys if k in legacy})
    data.setdefault('updatedAt', legacy.get('updatedAt', ''))
    try:
        validate(data, TABLES, legacy=True)
    except DataError as error:
        raise DataError('数据损坏，请核对分表与冷备后恢复', 503) from error
    if state is None:
        state = _identity()
        state['complete'] = False
        state['tables'] = [n for n, (p, _) in TABLES.items() if os.path.exists(p)]
        atomic_save_json(STATE, state)
    return data, state, issues


def _identity():
    return {'dataset': secrets.token_hex(16), 'queueKey': secrets.token_hex(32), 'tables': list(TABLES), 'complete': True}


def _meta(data, state, issues):
    return {'dataset': state['dataset'], 'issues': issues,
            'versions': {name: _version(name, data) for name in TABLES}}


def get_aggregated_data(name=None):
    with LOCK:
        data, state, issues = _snapshot()
        result = _table(name, data) if name else data
        if name:
            path = TABLES[name][0]
            result['updatedAt'] = (_read(path).get('updatedAt', '') if os.path.exists(path)
                                   and os.path.basename(path) not in issues else data['updatedAt'])
        return {**result, '_meta': _meta(data, state, issues)}


def get_queue_key():
    with LOCK:
        _, state, _ = _snapshot()
        return {'dataset': state['dataset'], 'key': state['queueKey']}


def _persist(data, state, names, *, restoring=False):
    stamp = datetime.datetime.now().isoformat(timespec='microseconds')
    files = {}
    for name, (path, _) in TABLES.items():
        if name in names or not state.get('complete') or not os.path.exists(path):
            files[path] = {**_table(name, data), 'updatedAt': stamp}
    data['updatedAt'] = stamp
    files[config.LEGACY_FILE] = data
    if restoring or not state.get('complete'):
        files[STATE] = {**state, 'tables': list(TABLES), 'complete': True}
    _commit(files, restoring)


def save_changes(payload, name=None, *, restore=False):
    changes = payload.get('changes')
    if name:
        changes = from_table(name, {k: v for k, v in payload.items() if k != '_meta'})
    if restore and 'policies' in payload and 'members' in payload and not payload.get('_meta'):
        raise DataError('旧页面不可覆盖全库，请保留草稿并刷新', 428)
    if not isinstance(changes, dict) or not changes or changes.keys() - DEFAULTS.keys():
        raise DataError('请提交有效的变更模块')
    names = [n for n, (_, fields) in TABLES.items() if changes.keys() & set(fields)]
    if restore:
        names = list(TABLES)
        if payload.get('restore') is not True:
            raise DataError('覆盖整库需要显式恢复')
    validate(changes, names)
    with LOCK:
        data, state, issues = _snapshot()
        meta = _meta(data, state, issues)
        check_base(payload, meta, names)
        if 'companies' in changes:
            company_names = [(c.get('name') or '').strip() for c in changes['companies']]
            if not all(company_names) or len(set(company_names)) != len(company_names):
                raise DataError('企业名称为空或重名，请核对')
        if 'companies' in changes or 'vehicles' in changes:
            companies = {c.get('id'): c for c in changes.get('companies', data['companies'])}
            for vehicle in changes.get('vehicles', data['vehicles']):
                company_id = vehicle.get('companyId')
                if company_id is None:
                    continue
                if type(company_id) not in (str, int) or company_id not in companies:
                    raise DataError('请核对车辆归属，解除关联后再删除企业')
                if vehicle.get('companyName') != companies[company_id].get('name'):
                    raise DataError('车辆与企业名称不一致，请刷新核对', 409)
        data.update(changes)
        dirty = [n for n in names if meta['versions'][n] != _version(n, data)]
        if restore:
            state = _identity()
            dirty = names
        if dirty:
            _persist(data, state, dirty, restoring=restore)
        return {'status': 'ok', 'dataset': state['dataset'],
                'versions': {n: _version(n, data) for n in names}}


def check_base(payload, current, names):
    if current['issues']:
        raise DataError('分表或冷备损坏，当前只读，请先恢复', 503)
    base = payload.get('_meta')
    if not isinstance(base, dict) or not isinstance(base.get('versions'), dict):
        raise DataError('缺少数据版本，请保留修改并刷新页面', 428)
    if base.get('dataset') != current['dataset'] or any(
            base['versions'].get(n) != current['versions'][n] for n in names):
        raise DataError('资料已在其他页面更新，请保留草稿并刷新核对', 409)


def update_payment_confirmation(payload):
    key, old = payload.get('recordKey'), payload.get('oldKey')
    if not isinstance(key, str) or not key or (old is not None and not isinstance(old, str)):
        raise DataError('缴费记录键无效')
    change = payload.get('confirmation')
    _check_record(change)
    expected = payload.get('expected')
    if not isinstance(expected, dict) or key not in expected or (old and old not in expected):
        raise DataError('缺少缴费基准，请刷新页面', 428)
    with LOCK:
        data, state, issues = _snapshot()
        meta = _meta(data, state, issues)
        check_base(payload, meta, [])
        if not payload['_meta']['versions'].get('payment-records'):
            raise DataError('缺少缴费表版本，请刷新页面', 428)
        records = data['paymentRecords']['confirmations']
        current = records.get(key)
        migrate = old and old != key
        if _content(current) != _content(change) or (migrate and old in records):
            for k in (key, old):
                if k and _content(records.get(k)) != _content(expected[k]):
                    raise DataError('该期缴费已变化，请核对后再同步', 409)
            if migrate:
                records.pop(old, None)
            records[key] = {**change, 'updatedAt': datetime.datetime.now().isoformat()}
            _persist(data, state, ['payment-records'])
        versions = {}
        if payload['_meta']['versions'].get('payment-records') == meta['versions']['payment-records']:
            versions['payment-records'] = _version('payment-records', data)
        return {'status': 'ok', 'record': records[key], 'versions': versions}


def restore_snapshot(path, value):
    """仅供停服恢复工具使用。允许目标表损坏，其他损坏表必须先处理。"""
    with LOCK:
        if path == config.LEGACY_FILE:
            _finish_batch()
            data = {k: value[k] for k in DEFAULTS if k in value}
            validate(data, TABLES)
            _persist(data, _identity(), TABLES, restoring=True)
            return
        name = next((n for n, (p, _) in TABLES.items() if p == path), None)
        if not name:
            raise DataError('请选择业务分表或完整聚合快照')
        changes = from_table(name, value)
        validate(changes, [name])
        data, _, issues = _snapshot()
        if set(issues) - {os.path.basename(path)}:
            raise DataError('存在其他损坏表，请使用完整聚合快照')
        data.update(changes)
        _persist(data, _identity(), [name], restoring=True)
