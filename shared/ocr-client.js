/*
 * 通用本地 HTTP OCR 验证码识别模块（对接 ddddocr-rs 服务）。
 * 各银行适配器通过调用 JNB.ocr.fillCaptcha(...) 传入精准的输入框与图片定位逻辑。
 */
(function (JNB) {
  const DEFAULT_ENDPOINT = 'http://127.0.0.1:9898';
  const SMS_EXCLUDE_PATTERN = /短信验证码|手机验证码|短信动态码|动态密码|短信码|sms|phone.?code/i;
  const GRAPHIC_CAPTCHA_PATTERN = /附加码|图形验证码|图片验证码|图形码|验证码|captcha|pic.?code|img.?code|verify.?code|valid.?code/i;

  function sendRuntimeMessage(payload) {
    return new Promise(resolve => {
      if (!chrome.runtime?.sendMessage) {
        resolve({ success: false, offline: true, error: '扩展消息通道不可用' });
        return;
      }
      chrome.runtime.sendMessage(payload, response => {
        if (chrome.runtime?.lastError) {
          resolve({
            success: false,
            offline: true,
            error: chrome.runtime.lastError.message || '无法连接后台 OCR 服务'
          });
          return;
        }
        resolve(response || { success: false, offline: true, error: '后台服务无响应' });
      });
    });
  }

  function checkHealth(endpoint = DEFAULT_ENDPOINT) {
    return sendRuntimeMessage({ action: 'ocrHealth', endpoint });
  }

  function recognizeImageData(imageDataUrl, options = {}) {
    return sendRuntimeMessage({
      action: 'ocrRecognize',
      image: imageDataUrl,
      charsetRange: options.charsetRange ?? 6,
      pngFix: Boolean(options.pngFix),
      colors: Array.isArray(options.colors) ? options.colors : [],
      endpoint: options.endpoint || DEFAULT_ENDPOINT,
      timeoutMs: options.timeoutMs || 3500
    });
  }

  function controlTextMeta(control) {
    const dom = JNB.dom;
    return [
      dom.nearbyLabelText(control),
      control.getAttribute('aria-label') || '',
      control.placeholder || '',
      control.name || '',
      control.id || ''
    ].join(' ').replace(/\s+/g, ' ').trim();
  }

  function findCaptchaInput(options = {}) {
    const dom = JNB.dom;
    const strictVisibility = Boolean(options.strictVisibility);
    const excludePattern = options.excludePattern || SMS_EXCLUDE_PATTERN;
    const labelPattern = options.labelPattern || GRAPHIC_CAPTCHA_PATTERN;
    const getLabelText = options.getLabelText || controlTextMeta;

    const isUsableInput = el => Boolean(
      el
      && el.tagName === 'INPUT'
      && !['hidden', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file'].includes(
        String(el.type || '').toLowerCase()
      )
      && !el.disabled
      && !el.readOnly
      && dom.isVisible(el, strictVisibility)
    );

    for (const selector of options.selectors || []) {
      const candidates = [...document.querySelectorAll(selector)].filter(isUsableInput);
      const matched = candidates.find(el => !excludePattern.test(getLabelText(el)));
      if (matched) return matched;
    }

    const allInputs = [...document.querySelectorAll('input')].filter(isUsableInput);
    return allInputs.find(el => {
      const text = getLabelText(el);
      return labelPattern.test(text) && !excludePattern.test(text);
    }) || null;
  }

  function isLoadedImageElement(el, strictVisibility = false) {
    const dom = JNB.dom;
    if (!el || !dom.isVisible(el, strictVisibility)) return false;
    if (el.tagName === 'CANVAS') {
      return (el.width || 0) > 0 && (el.height || 0) > 0;
    }
    if (el.tagName === 'IMG') {
      const src = String(el.getAttribute('src') || el.src || '').trim();
      if (!src) return false;
      if (src.startsWith('data:image/')) return true;
      return Boolean(el.complete && el.naturalWidth > 0 && el.naturalHeight > 0);
    }
    return false;
  }

  function isLikelyCaptchaImage(el, strictVisibility = false) {
    if (!isLoadedImageElement(el, strictVisibility)) return false;
    const width = el.naturalWidth || el.width || el.getBoundingClientRect?.().width || 0;
    const height = el.naturalHeight || el.height || el.getBoundingClientRect?.().height || 0;
    // 跳过极小的提示图标（如 16x16 问号/感叹号图标）
    if (width > 0 && height > 0 && (width < 32 || height < 14)) return false;
    return true;
  }

  function findCaptchaImageNear(input, options = {}) {
    const dom = JNB.dom;
    const strictVisibility = Boolean(options.strictVisibility);

    for (const selector of options.selectors || []) {
      const candidates = [...document.querySelectorAll(selector)]
        .filter(el => isLikelyCaptchaImage(el, strictVisibility));
      if (candidates.length > 0) return candidates[0];
    }

    if (!input) return null;

    const containerSelectors = options.containerSelectors || [
      '.el-form-item',
      '.form-item',
      '.form-group',
      '.form-row',
      'tr',
      '[role="group"]'
    ];
    let scope = null;
    for (const sel of containerSelectors) {
      const found = input.closest?.(sel);
      if (found) {
        scope = found;
        break;
      }
    }
    if (!scope) scope = input.parentElement?.parentElement || input.parentElement;
    if (!scope) return null;

    const media = [...scope.querySelectorAll('img, canvas')]
      .filter(el => isLikelyCaptchaImage(el, strictVisibility));
    if (media.length > 0) return media[0];

    // 如果尚未完成加载但节点已挂载，返回元素让上层 waitForCondition 等待加载完成
    const pending = [...scope.querySelectorAll('img, canvas')]
      .filter(el => dom.isVisible(el, strictVisibility));
    return pending[0] || null;
  }

  function cropScreenshotDataUrl(screenshotDataUrl, rect) {
    return new Promise((resolve, reject) => {
      if (typeof Image !== 'function' || typeof document.createElement !== 'function') {
        reject(new Error('当前环境不支持截图裁剪'));
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const dpr = window.devicePixelRatio || 1;
          const sx = Math.max(0, Math.round(rect.left * dpr));
          const sy = Math.max(0, Math.round(rect.top * dpr));
          const sw = Math.max(1, Math.round(rect.width * dpr));
          const sh = Math.max(1, Math.round(rect.height * dpr));
          const canvas = document.createElement('canvas');
          canvas.width = sw;
          canvas.height = sh;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
          resolve(canvas.toDataURL('image/png'));
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('加载标签页截图失败'));
      img.src = screenshotDataUrl;
    });
  }

  async function captureElementImage(element) {
    if (!element) throw new Error('未找到验证码图片元素');

    if (element.tagName === 'CANVAS') {
      return element.toDataURL('image/png');
    }

    if (element.tagName === 'IMG') {
      const src = String(element.getAttribute('src') || element.src || '').trim();
      if (src.startsWith('data:image/')) {
        return src;
      }

      if (typeof document.createElement === 'function') {
        try {
          const width = element.naturalWidth || element.width || Math.round(element.getBoundingClientRect().width);
          const height = element.naturalHeight || element.height || Math.round(element.getBoundingClientRect().height);
          if (width > 0 && height > 0) {
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext?.('2d');
            if (ctx) {
              ctx.drawImage(element, 0, 0, width, height);
              return canvas.toDataURL('image/png');
            }
          }
        } catch {
          // 跨域图片导致 canvas tainted 时，走后台可见区域截图裁剪兜底，绝不重新请求验证码 URL
        }
      }
    }

    const rect = element.getBoundingClientRect?.();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      throw new Error('验证码图片尺寸无效');
    }
    const shot = await sendRuntimeMessage({ action: 'captureTabScreenshot' });
    if (!shot?.success || !shot.dataUrl) {
      throw new Error(shot?.error || '无法截取验证码图片');
    }
    return cropScreenshotDataUrl(shot.dataUrl, rect);
  }

  function normalizeCaptchaText(rawText, options = {}) {
    let text = String(rawText || '').replace(/\s+/g, '');
    if (options.stripNonAlnum !== false) {
      text = text.replace(/[^0-9a-zA-Z]/g, '');
    }
    if (options.uppercase) text = text.toUpperCase();
    if (options.lowercase) text = text.toLowerCase();
    if (typeof options.normalize === 'function') {
      text = String(options.normalize(text) || '');
    }
    return text;
  }

  /**
   * 通用图形验证码识别与自动回填入口。
   * 各银行适配器分别提供精准的 findInput / findImage / applyValue / charsetRange 等参数调用本方法。
   */
  async function fillCaptcha(options = {}) {
    const dom = JNB.dom;
    const ctx = options.ctx || {};
    const label = options.label || '图形验证码';
    const isCurrent = typeof ctx.isCurrentRun === 'function' ? ctx.isCurrentRun : () => true;

    if (ctx.ocrEnabled === false) {
      return { status: 'disabled', text: '', label };
    }
    if (!isCurrent()) {
      return { status: 'skipped', text: '', label };
    }

    const findInput = options.findInput || (() => findCaptchaInput(options.inputOptions));
    const input = findInput();
    if (!input || input.disabled || input.readOnly) {
      return { status: 'not-found', text: '', label };
    }

    const findImage = options.findImage || (el => findCaptchaImageNear(el, options.imageOptions));
    const strictVisibility = Boolean(options.strictVisibility);
    const waitImageMs = options.waitImageMs ?? 2000;
    const hasInitialImageNode = Boolean(findImage(input));
    const effectiveWaitMs = hasInitialImageNode ? waitImageMs : Math.min(waitImageMs, 250);

    const imageEl = await dom.waitForCondition(() => {
      const currentInput = findInput() || input;
      const candidate = findImage(currentInput);
      return isLoadedImageElement(candidate, strictVisibility) ? candidate : null;
    }, effectiveWaitMs, isCurrent);

    if (!isCurrent()) {
      return { status: 'skipped', text: '', label };
    }
    if (!imageEl) {
      return { status: 'not-found', text: '', label };
    }

    let imageDataUrl = '';
    try {
      imageDataUrl = await captureElementImage(imageEl);
    } catch (error) {
      return { status: 'failed', text: '', label, error: error?.message || '取图失败' };
    }

    if (!isCurrent()) {
      return { status: 'skipped', text: '', label };
    }

    const resp = await recognizeImageData(imageDataUrl, {
      charsetRange: options.charsetRange ?? 6,
      pngFix: Boolean(options.pngFix),
      colors: options.colors,
      endpoint: options.endpoint || ctx.ocrEndpoint || DEFAULT_ENDPOINT,
      timeoutMs: options.timeoutMs
    });

    if (!isCurrent()) {
      return { status: 'skipped', text: '', label };
    }
    if (!resp?.success) {
      return {
        status: resp?.offline ? 'offline' : 'failed',
        text: '',
        label,
        error: resp?.error || '识别失败'
      };
    }

    const text = normalizeCaptchaText(resp.text, options);
    const minLength = options.minLength ?? 4;
    const maxLength = options.maxLength ?? 6;
    if (!text || text.length < minLength || text.length > maxLength) {
      return {
        status: 'failed',
        text,
        label,
        error: `识别结果长度异常(${text || '空'})`
      };
    }

    const targetInput = findInput() || input;
    if (!targetInput || targetInput.disabled || targetInput.readOnly) {
      return { status: 'not-found', text: '', label };
    }

    if (typeof options.applyValue === 'function') {
      options.applyValue(targetInput, text);
    } else {
      dom.setControlValue(targetInput, text, true);
    }

    return {
      status: 'filled',
      text,
      label,
      elapsedMs: resp.elapsedMs || 0
    };
  }

  JNB.ocr = {
    DEFAULT_ENDPOINT,
    checkHealth,
    recognizeImageData,
    captureElementImage,
    findCaptchaInput,
    findCaptchaImageNear,
    normalizeCaptchaText,
    fillCaptcha
  };
})(globalThis.JNB = globalThis.JNB || {});
