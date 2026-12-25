const DEFAULT_OCR_ENDPOINT = 'http://127.0.0.1:9898';

function configureSidePanel() {
  if (!chrome.sidePanel?.setPanelBehavior) return;
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}

if (chrome.runtime?.onInstalled) {
  chrome.runtime.onInstalled.addListener(configureSidePanel);
}

if (chrome.runtime?.onStartup) {
  chrome.runtime.onStartup.addListener(configureSidePanel);
}

configureSidePanel();

if (chrome.action?.onClicked) {
  chrome.action.onClicked.addListener(tab => {
    if (chrome.sidePanel?.open && tab?.windowId != null) {
      chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    }
  });
}

function normalizeEndpoint(raw) {
  const value = String(raw || DEFAULT_OCR_ENDPOINT).trim().replace(/\/+$/, '');
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(value)
    ? value
    : DEFAULT_OCR_ENDPOINT;
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, controller ? { ...options, signal: controller.signal } : options);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function checkOcrHealth(endpoint) {
  const baseUrl = normalizeEndpoint(endpoint);
  const started = Date.now();
  try {
    const resp = await fetchWithTimeout(`${baseUrl}/status`, { method: 'GET', cache: 'no-store' }, 1200);
    if (!resp.ok) {
      return { online: false, endpoint: baseUrl, error: `HTTP ${resp.status}` };
    }
    const body = await resp.json().catch(() => null);
    if (body && body.success) {
      return {
        online: true,
        endpoint: baseUrl,
        latencyMs: Date.now() - started,
        ocrEnabled: body.data?.ocr_enabled !== false,
        version: body.data?.version || ''
      };
    }
    return { online: false, endpoint: baseUrl, error: body?.error || '服务响应异常' };
  } catch (error) {
    return {
      online: false,
      endpoint: baseUrl,
      error: error?.name === 'AbortError' ? '连接超时' : '本机识别服务未启动'
    };
  }
}

async function recognizeCaptcha(request) {
  const baseUrl = normalizeEndpoint(request.endpoint);
  const payload = {
    image: String(request.image || ''),
    png_fix: Boolean(request.pngFix)
  };
  if (request.charsetRange !== undefined && request.charsetRange !== null && request.charsetRange !== '') {
    payload.charset_range = request.charsetRange;
  }
  if (Array.isArray(request.colors) && request.colors.length > 0) {
    payload.colors = request.colors;
  }

  try {
    const resp = await fetchWithTimeout(`${baseUrl}/ocr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, Number(request.timeoutMs) || 3500);

    const body = await resp.json().catch(() => null);
    if (!resp.ok || !body?.success) {
      return {
        success: false,
        offline: false,
        error: body?.error || `OCR 接口错误 (HTTP ${resp.status})`
      };
    }
    return {
      success: true,
      offline: false,
      text: String(body.data?.text || ''),
      elapsedMs: Number(body.elapsed_ms) || 0
    };
  } catch (error) {
    return {
      success: false,
      offline: true,
      error: error?.name === 'AbortError' ? 'OCR 识别超时' : '本机识别服务未启动'
    };
  }
}

function captureTabScreenshot(sender) {
  return new Promise(resolve => {
    if (!chrome.tabs?.captureVisibleTab) {
      resolve({ success: false, error: '当前环境不支持页面截图裁剪' });
      return;
    }
    const windowId = sender?.tab?.windowId;
    chrome.tabs.captureVisibleTab(windowId, { format: 'png' }, dataUrl => {
      if (chrome.runtime?.lastError || !dataUrl) {
        resolve({ success: false, error: chrome.runtime?.lastError?.message || '页面截图失败' });
        return;
      }
      resolve({ success: true, dataUrl });
    });
  });
}

if (chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (!request || typeof request.action !== 'string') return false;

    if (request.action === 'ocrHealth') {
      checkOcrHealth(request.endpoint).then(sendResponse);
      return true;
    }

    if (request.action === 'ocrRecognize') {
      recognizeCaptcha(request).then(sendResponse);
      return true;
    }

    if (request.action === 'captureTabScreenshot') {
      captureTabScreenshot(sender).then(sendResponse);
      return true;
    }

    return false;
  });
}
