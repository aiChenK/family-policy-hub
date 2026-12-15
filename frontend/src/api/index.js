const TOKEN_KEY = 'family_insurance_token';
const CACHE_KEY = 'family_insurance_data';
const PENDING_PAYMENTS_KEY = 'family_insurance_pending_payments';
const PHONE_CACHE_KEY = 'family_insurance_phones';

let unauthorizedListeners = [];

let queueKey;
let queueDataset;
let queueSnapshot;

async function responseJson(res) {
  const result = await res.json();
  if (!res.ok) {
    const error = new Error(result.detail || result.message || result.error || `请求失败（HTTP ${res.status}）`);
    error.status = res.status;
    throw error;
  }
  return result;
}

export const AppApi = {
  onUnauthorized(callback) {
    if (typeof callback === 'function') {
      unauthorizedListeners.push(callback);
    }
  },

  notifyUnauthorized() {
    this.clearToken();
    unauthorizedListeners.forEach(cb => {
      try { cb(); } catch (e) { console.error(e); }
    });
  },

  getToken() {
    return sessionStorage.getItem(TOKEN_KEY) || '';
  },

  setToken(token) {
    sessionStorage.setItem(TOKEN_KEY, token);
  },

  clearToken() {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  },

  clearLocalCache() {
    localStorage.removeItem(CACHE_KEY);
    localStorage.removeItem(PHONE_CACHE_KEY);
    localStorage.removeItem(TOKEN_KEY);
    queueKey = queueDataset = queueSnapshot = null;
  },

  async openQueue(dataset) {
    queueDataset = dataset;
    queueKey = null;
    queueSnapshot = localStorage.getItem(PENDING_PAYMENTS_KEY);
    const stored = JSON.parse(queueSnapshot || 'null');
    if (stored && (Array.isArray(stored) || stored.dataset !== dataset)) {
      throw new Error('检测到旧版或其他数据集的待同步记录，已隔离。请先导出核对或切回原库');
    }
    if (!crypto.subtle) {
      if (stored) throw new Error('请在 HTTPS 或本机打开以解锁待同步记录');
      return [];
    }
    const result = await responseJson(await this.fetchWithAuth('/api/queue-key'));
    if (result.dataset !== dataset || queueDataset !== dataset) throw new Error('数据集已变化，请重新加载');
    const bytes = Uint8Array.from(result.key.match(/../g), hex => parseInt(hex, 16));
    queueKey = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    if (!stored) return [];
    const decoded = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(stored.iv) }, queueKey, new Uint8Array(stored.cipher)
    );
    return JSON.parse(new TextDecoder().decode(decoded));
  },

  async storePendingPayments(changes) {
    if (!queueKey) throw new Error('无法安全暂存，请使用 HTTPS 或本机访问，恢复连接后再提交');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv }, queueKey, new TextEncoder().encode(JSON.stringify(changes))
    );
    if (!queueKey || localStorage.getItem(PENDING_PAYMENTS_KEY) !== queueSnapshot) {
      throw new Error('本机暂存内容已变化，请刷新核对');
    }
    const next = changes.length ? JSON.stringify({
      dataset: queueDataset, iv: Array.from(iv), cipher: Array.from(new Uint8Array(cipher))
    }) : null;
    if (next) localStorage.setItem(PENDING_PAYMENTS_KEY, next);
    else localStorage.removeItem(PENDING_PAYMENTS_KEY);
    queueSnapshot = next;
  },

  queuedCopy() {
    return localStorage.getItem(PENDING_PAYMENTS_KEY);
  },

  discardQueue(expected) {
    if (this.queuedCopy() !== expected) throw new Error('队列已变化，请重新核对');
    localStorage.removeItem(PENDING_PAYMENTS_KEY);
  },

  /**
   * 统一附带 Bearer Token 的 Fetch 封装
   */
  async fetchWithAuth(url, options = {}) {
    options.headers = options.headers || {};
    const token = this.getToken();
    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }
    const target = new URL(url, location.origin);
    if (target.origin !== location.origin || !target.pathname.startsWith('/api/')) throw new Error('仅允许本站接口');
    const res = await fetch(target, { ...options, redirect: 'error' });
    if (res.status === 401) {
      this.notifyUnauthorized();
      const err = new Error('UNAUTHORIZED');
      err.status = 401;
      throw err;
    }
    return res;
  },

  /**
   * 查询服务端密码保护开启状态及当前 Token 有效性
   */
  async checkAuthStatus() {
    const headers = {};
    const token = this.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const result = await responseJson(await fetch('/api/auth/status', { headers, cache: 'no-store' }));
    if (typeof result.auth_required !== 'boolean' || typeof result.authenticated !== 'boolean') {
      throw new Error('无法确认认证状态');
    }
    return { authRequired: result.auth_required, authenticated: result.authenticated };
  },

  /**
   * 提交访问密码换取 Token
   */
  async login(password) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    const json = await res.json();
    if (res.ok && json.token) {
      this.setToken(json.token);
      return { success: true, token: json.token };
    }
    return {
      success: false,
      error: json.error || '访问密码错误，请重新输入'
    };
  },

  async loadData() {
    return responseJson(await this.fetchWithAuth('/api/data', { cache: 'no-store' }));
  },

  async loadInsurancePhones() {
    return responseJson(await this.fetchWithAuth('/api/insurance-phones'));
  },

  async saveData(changes, meta, restore) {
    const res = await this.fetchWithAuth(restore ? '/api/data' : '/api/data/changes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ changes, _meta: meta, restore })
    });
    const result = await responseJson(res);
    if (result.status !== 'ok' || !result.versions) throw new Error('未收到保存确认，请重新核对');
    return result;
  },

  async confirmPaymentRecord(change, meta) {
    const body = JSON.stringify({ recordKey: change.key, oldKey: change.oldKey,
      confirmation: change.record, expected: change.expected, _meta: meta });
    let res;
    try {
      res = await this.fetchWithAuth('/api/payment-records/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body
      });
    } catch (error) {
      if (error instanceof TypeError) return null;
      throw error;
    }
    const result = await responseJson(res);
    if (result.status !== 'ok' || !result.record) throw new Error('未收到缴费确认');
    return result;
  },

  /**
   * 上传文件附件 (支持 PDF、图片，支持指定子归档目录)
   * 采用原生 FormData 流式直传，告别大文件 Base64 编码掉帧与内存膨胀
   */
  async uploadAttachment(category, file, subfolder = '') {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', category || 'personal');
    formData.append('subfolder', subfolder || '');

    const res = await this.fetchWithAuth('/api/attachments/upload', {
      method: 'POST',
      body: formData
    });
    return (await responseJson(res)).attachment;
  },

  /**
   * 扫描孤儿附件状态与列表
   */
  async getOrphanAttachments() {
    const res = await this.fetchWithAuth('/api/attachments/orphans');
    return responseJson(res);
  },

  /**
   * 仅清理已核对的无引用附件
   */
  async cleanOrphanAttachments(items) {
    const res = await this.fetchWithAuth('/api/attachments/orphans/clean', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items })
    });
    return responseJson(res);
  },

  /**
   * 获取 AI 识单引擎配置 (脱敏)
   */
  async getAiSettings() {
    const res = await this.fetchWithAuth('/api/settings/ai');
    if (!res.ok) throw new Error('获取 AI 配置失败');
    return await res.json();
  },

  /**
   * 保存 AI 识单引擎配置
   */
  async saveAiSettings(payload) {
    const res = await this.fetchWithAuth('/api/settings/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return responseJson(res);
  },

  /**
   * 测试 AI 配置连接
   */
  async testAiSettings(payload) {
    const res = await this.fetchWithAuth('/api/settings/ai/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return responseJson(res);
  },

  /**
   * 上传并使用 AI 解析车险保单 (PDF / 图片)
   * 支持同时选择多个保单文件
   */
  async parseVehiclePolicy(files, plateNo = '') {
    const formData = new FormData();
    formData.append('plateNo', plateNo || '');
    if (Array.isArray(files)) {
      files.forEach((f, idx) => {
        formData.append(`file_${idx}`, f);
      });
    } else if (files) {
      formData.append('file_0', files);
    }

    const res = await this.fetchWithAuth('/api/vehicles/parse-policy', {
      method: 'POST',
      body: formData
    });

    const json = await res.json();
    if (!res.ok) {
      const err = new Error(json.detail || json.message || json.error || 'AI 保单解析失败');
      err.data = json;
      throw err;
    }
    return json;
  }
};
