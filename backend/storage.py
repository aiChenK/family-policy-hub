"""两个 HTTP 引擎共用的存储入口。"""
from functools import partial

from .storage_json import (
    LOCK, TABLES, DataError, atomic_save_json, get_aggregated_data, get_queue_key,
    save_changes, update_payment_confirmation, DEFAULT_INSURANCE_PHONES,
)
from .storage_attachments import (
    format_file_size, save_attachment_file, save_attachment_bytes, get_attachment_path,
    resolve_download_filename, get_all_referenced_attachments, scan_orphan_attachments,
    clean_orphan_attachments,
)
from .storage_ai import load_ai_settings, get_safe_ai_settings, save_ai_settings, resolve_settings

# 旧分表入口也必须经过相同的版本检查和批次提交。
load_policies_data = partial(get_aggregated_data, 'policies')
load_history_data = partial(get_aggregated_data, 'history')
load_vehicles_data = partial(get_aggregated_data, 'vehicles')
load_companies_data = partial(get_aggregated_data, 'companies')
load_payment_records_data = partial(get_aggregated_data, 'payment-records')
load_insurance_phones_data = partial(get_aggregated_data, 'insurance-phones')
save_companies_data = partial(save_changes, name='companies')
save_payment_records_data = partial(save_changes, name='payment-records')
save_insurance_phones_data = partial(save_changes, name='insurance-phones')
save_aggregated_data = partial(save_changes, restore=True)
