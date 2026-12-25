(function (JNB) {
  const storage = JNB.storage;
  const DEFAULT_OCR_ENDPOINT = 'http://127.0.0.1:9898';

  const elements = {
    addProfile: document.getElementById('addProfile'),
    editProfile: document.getElementById('editProfile'),
    deleteProfile: document.getElementById('deleteProfile'),
    profileSelect: document.getElementById('profileSelect'),
    profileSummary: document.getElementById('profileSummary'),
    activeBank: document.getElementById('activeBank'),
    fillButton: document.getElementById('fillButton'),
    status: document.getElementById('status'),
    ocrAutoFill: document.getElementById('ocrAutoFill'),
    ocrStatusDot: document.getElementById('ocrStatusDot'),
    ocrStatusText: document.getElementById('ocrStatusText'),
    refreshOcrStatus: document.getElementById('refreshOcrStatus'),
    bankLinks: document.getElementById('bankLinks'),
    importData: document.getElementById('importData'),
    exportData: document.getElementById('exportData'),
    importFile: document.getElementById('importFile')
  };

  let profiles = [];
  let currentBankKey = '';
  let currentWindowId = null;
  let isFilling = false;
  let ocrAutoFill = true;
  let ocrEndpoint = DEFAULT_OCR_ENDPOINT;
  let ocrHealthTimer = null;

  document.addEventListener('DOMContentLoaded', initialize);

  async function initialize() {
    // 清理 1.4.3 保存的额度页响应，只删除该版本的旧键。
    chrome.storage.local.remove('jnb27BankcommApiCache');
    renderBankLinks();
    currentWindowId = await queryCurrentWindowId();
    await loadOcrSettings();
    await loadProfiles();
    await detectCurrentBank();
    refreshOcrHealth();

    if (typeof setInterval === 'function') {
      ocrHealthTimer = setInterval(() => {
        if (document.visibilityState !== 'hidden') refreshOcrHealth(true);
      }, 10000);
    }
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('focus', () => refreshOcrHealth(true));
      window.addEventListener('unload', () => {
        if (ocrHealthTimer !== null && typeof clearInterval === 'function') {
          clearInterval(ocrHealthTimer);
          ocrHealthTimer = null;
        }
      });
    }

    if (elements.ocrAutoFill) {
      elements.ocrAutoFill.addEventListener('change', async () => {
        ocrAutoFill = Boolean(elements.ocrAutoFill.checked);
        await storage.set({ ocrAutoFill });
        if (ocrAutoFill) refreshOcrHealth(true);
      });
    }
    if (elements.refreshOcrStatus) {
      elements.refreshOcrStatus.addEventListener('click', () => refreshOcrHealth(false));
    }

    elements.addProfile.addEventListener('click', () => openEditor('add'));
    elements.editProfile.addEventListener('click', () => {
      const profile = getSelectedProfile();
      if (profile) openEditor('edit', profile.id);
    });
    elements.deleteProfile.addEventListener('click', deleteSelectedProfile);
    elements.profileSelect.addEventListener('change', async () => {
      await storage.set({ selectedProfileId: elements.profileSelect.value });
      renderProfile();
    });
    elements.fillButton.addEventListener('click', fillCurrentPage);
    elements.exportData.addEventListener('click', exportProfiles);
    elements.importData.addEventListener('click', () => elements.importFile.click());
    elements.importFile.addEventListener('change', importProfiles);

    chrome.tabs?.onActivated?.addListener(activeInfo => {
      if (currentWindowId !== null && activeInfo?.windowId != null && activeInfo.windowId !== currentWindowId) {
        return;
      }
      detectCurrentBank(true);
    });

    chrome.tabs?.onUpdated?.addListener((tabId, changeInfo, tab) => {
      if (currentWindowId !== null && tab?.windowId != null && tab.windowId !== currentWindowId) {
        return;
      }
      if (!tab?.active) return;
      if (changeInfo?.url || changeInfo?.status === 'loading' || changeInfo?.status === 'complete') {
        detectCurrentBank();
      }
    });

    chrome.windows?.onFocusChanged?.addListener(windowId => {
      if (currentWindowId !== null && windowId === currentWindowId) {
        detectCurrentBank();
      }
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      if (changes.profiles || changes.selectedProfileId) {
        loadProfiles();
      }
      if (changes.ocrAutoFill || changes.ocrEndpoint) {
        loadOcrSettings().then(() => refreshOcrHealth(true));
      }
    });
  }

  async function loadOcrSettings() {
    const stored = await storage.get(['ocrAutoFill', 'ocrEndpoint']);
    ocrAutoFill = stored.ocrAutoFill !== false;
    ocrEndpoint = stored.ocrEndpoint || DEFAULT_OCR_ENDPOINT;
    if (elements.ocrAutoFill) {
      elements.ocrAutoFill.checked = ocrAutoFill;
    }
  }

  function renderOcrStatus(state, text) {
    if (elements.ocrStatusDot) {
      elements.ocrStatusDot.className = `ocr-dot is-${state}`;
    }
    if (elements.ocrStatusText) {
      elements.ocrStatusText.textContent = text;
    }
  }

  function refreshOcrHealth(silent = false) {
    if (!elements.ocrStatusDot && !elements.ocrStatusText) return Promise.resolve();
    if (!silent) {
      renderOcrStatus('checking', '检测本机服务中…');
    }
    return new Promise(resolve => {
      if (!chrome.runtime?.sendMessage) {
        renderOcrStatus('offline', '本机服务离线');
        resolve();
        return;
      }
      chrome.runtime.sendMessage({ action: 'ocrHealth', endpoint: ocrEndpoint }, response => {
        if (chrome.runtime?.lastError || !response?.online) {
          renderOcrStatus('offline', '本机服务未启动');
          resolve();
          return;
        }
        const latency = typeof response.latencyMs === 'number' ? ` (${response.latencyMs}ms)` : '';
        renderOcrStatus('online', `本机服务在线${latency}`);
        resolve();
      });
    });
  }

  function renderBankLinks() {
    if (!elements.bankLinks) return;
    elements.bankLinks.replaceChildren();
    for (const bank of JNB.listBanks()) {
      for (const link of bank.links) {
        const anchor = document.createElement('a');
        anchor.href = link.url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.textContent = link.label;
        elements.bankLinks.append(anchor);
      }
    }
  }

  async function loadProfiles() {
    const stored = await storage.get(['profiles', 'infoList', 'selectedProfileId']);
    let source = stored.profiles;

    if (!Array.isArray(source) && Array.isArray(stored.infoList)) {
      source = stored.infoList;
    }

    profiles = Array.isArray(source) ? source.filter(Boolean).map(storage.normalizeProfile) : [];
    if (!Array.isArray(stored.profiles) && profiles.length > 0) {
      await storage.set({ profiles });
    }
    renderProfileOptions(stored.selectedProfileId);
  }

  function renderProfileOptions(preferredId = '') {
    const selectedId = preferredId || elements.profileSelect.value;
    elements.profileSelect.replaceChildren();

    if (profiles.length === 0) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = '还没有预约资料';
      elements.profileSelect.append(option);
      elements.fillButton.disabled = true;
      elements.editProfile.disabled = true;
      elements.deleteProfile.disabled = true;
      elements.profileSummary.textContent = '添加姓名、身份证号和手机号后即可使用一键填写。';
      elements.profileSummary.className = 'profile-summary empty-summary';
      return;
    }

    for (const profile of profiles) {
      const option = document.createElement('option');
      option.value = profile.id;
      option.textContent = profile.userName || '未命名资料';
      elements.profileSelect.append(option);
    }

    const selectionExists = profiles.some(profile => profile.id === selectedId);
    elements.profileSelect.value = selectionExists ? selectedId : profiles[0].id;
    elements.fillButton.disabled = isFilling || !currentBankKey;
    elements.editProfile.disabled = false;
    elements.deleteProfile.disabled = false;
    elements.profileSummary.className = 'profile-summary';
    renderProfile();
    storage.set({ selectedProfileId: elements.profileSelect.value });
  }

  function renderProfile() {
    const profile = getSelectedProfile();
    if (!profile) return;

    const bank = JNB.getBank(currentBankKey);
    const branch = bank ? profile.branches[currentBankKey] : '';
    const details = [
      `证件号 ${maskIdCard(profile.idCard)}`,
      `手机 ${maskPhone(profile.phone)}`,
      `预约数量 ${profile.appointmentQuantity} 枚`
    ];

    if (profile.district) details.push(profile.district);
    if (profile.appointmentDate) details.push(`兑换日期 ${profile.appointmentDate}`);
    if (branch) details.push(`${bank.label}网点 ${branch}`);
    if (!branch && bank) {
      details.push(`尚未设置${bank.label}常用网点`);
      if (profile.legacyBranch) details.push(`旧版网点待确认 ${profile.legacyBranch}`);
    }
    if (!bank && profile.legacyBranch) details.push(`旧版网点偏好 ${profile.legacyBranch}`);

    elements.profileSummary.textContent = details.join(' · ');
  }

  async function detectCurrentBank(clearStatusOnSwitch = false) {
    const tab = await queryActiveTab();
    const hostname = safeHostname(tab && tab.url);
    const bank = JNB.detectBankByHost(hostname);
    const nextBankKey = bank ? bank.key : '';
    const bankChanged = nextBankKey !== currentBankKey;
    currentBankKey = nextBankKey;

    if (bank) {
      elements.activeBank.textContent = bank.label;
      elements.activeBank.hidden = false;
      elements.activeBank.classList.add('bank-ready');
    } else {
      elements.activeBank.textContent = '';
      elements.activeBank.hidden = true;
      elements.activeBank.classList.remove('bank-ready');
    }

    elements.fillButton.disabled = isFilling || !currentBankKey || profiles.length === 0;
    if ((clearStatusOnSwitch || bankChanged) && !isFilling) {
      setStatus('');
    }
    renderProfile();
  }

  function safeHostname(url) {
    if (!url) return '';
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  }

  function getSelectedProfile() {
    return profiles.find(profile => profile.id === elements.profileSelect.value) || null;
  }

  async function fillCurrentPage() {
    const profile = getSelectedProfile();
    if (!profile || !currentBankKey) return;

    isFilling = true;
    elements.fillButton.disabled = true;
    setStatus('正在填写预约资料…');
    const tab = await queryActiveTab();

    if (!tab || !tab.id) {
      isFilling = false;
      setStatus('无法获取当前页面，请重新打开预约页。', 'error');
      elements.fillButton.disabled = !currentBankKey || profiles.length === 0;
      return;
    }

    chrome.tabs.sendMessage(tab.id, {
      action: 'fillAppointment',
      bankKey: currentBankKey,
      profile,
      ocrSettings: {
        enabled: ocrAutoFill,
        endpoint: ocrEndpoint
      }
    }, response => {
      isFilling = false;
      elements.fillButton.disabled = !currentBankKey || profiles.length === 0;

      if (chrome.runtime.lastError) {
        setStatus('页面脚本尚未连接，请刷新银行预约页面后重试。', 'error');
        return;
      }

      if (!response || !response.success) {
        setStatus(response?.message || '没有找到可填写的预约表单。', 'error');
        return;
      }

      if (response.captchaStatus === 'offline') {
        renderOcrStatus('offline', '本机服务未启动');
      } else if (response.captchaStatus === 'filled') {
        renderOcrStatus('online', '本机服务在线');
      }

      const filled = response.filled.join('、') || '未找到个人资料字段';
      const missing = response.missing.length > 0
        ? `。待核对 ${response.missing.join('、')}`
        : '';
      const branchMessage = response.branchStatus === 'selected'
        ? '，网点已选定'
        : response.branchStatus === 'typed'
          ? '，网点名称已输入，请确认候选项'
          : response.branchStatus === 'unset'
            ? '，请先设置该银行常用网点'
            : response.branchStatus === 'step-complete'
              ? '，预约网点步骤已完成'
              : response.branchStatus === 'missing'
                ? '，请在预约页手动选定网点'
                : '';
      const dateMessage = response.dateStatus === 'selected'
        ? '，兑换日期已选定'
        : response.dateStatus === 'unset'
          ? '，请先设置兑换日期偏好'
          : response.dateStatus === 'missing'
            ? '，兑换日期尚未匹配'
            : '';
      const stepMessage = response.stepStatus === 'next-step'
        ? '，当前步骤已填写，需进入个人信息步骤后再次回填'
        : '';
      setStatus(`已填入 ${filled}${missing}${branchMessage}${dateMessage}${stepMessage}。${response.reminder}`,
        response.missing.length > 0
          ? 'error'
          : response.stepStatus === 'next-step' || response.stepStatus === 'needs-review' || response.branchStatus === 'typed'
            ? 'warning'
            : 'success');
    });
  }

  function setStatus(message, type = '') {
    elements.status.textContent = message;
    elements.status.className = `status-message ${type}`.trim();
  }

  async function openEditor(mode, profileId = '') {
    const parameters = new URLSearchParams({ mode });
    if (profileId) parameters.set('id', profileId);

    chrome.windows.create({
      url: chrome.runtime.getURL(`edit.html?${parameters.toString()}`),
      type: 'popup',
      width: 470,
      height: 760,
      focused: true
    });
  }

  async function deleteSelectedProfile() {
    const profile = getSelectedProfile();
    if (!profile) return;

    if (!confirm(`删除“${profile.userName}”的预约资料？`)) return;

    profiles = profiles.filter(item => item.id !== profile.id);
    await storage.set({ profiles });
    renderProfileOptions(profiles[0]?.id || '');
    setStatus('资料已删除。', 'success');
  }

  async function exportProfiles() {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      profiles
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = '纪念币预约资料备份.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    setStatus('资料备份已导出。', 'success');
  }

  async function importProfiles(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const parsed = JSON.parse(await file.text());
      const imported = Array.isArray(parsed) ? parsed : parsed.profiles;
      if (!Array.isArray(imported)) throw new Error('资料格式不正确');

      profiles = imported.filter(Boolean).map(storage.normalizeProfile).filter(profile =>
        profile.userName || profile.idCard || profile.phone
      );
      await storage.set({ profiles, selectedProfileId: profiles[0]?.id || '' });
      renderProfileOptions(profiles[0]?.id || '');
      setStatus(`已导入 ${profiles.length} 条资料。旧版网点偏好需要按银行重新设置。`, 'success');
    } catch (error) {
      setStatus(error.message || '无法读取该资料文件。', 'error');
    } finally {
      elements.importFile.value = '';
    }
  }

  function maskIdCard(value) {
    if (!value) return '未填写证件号';
    return value.length >= 8 ? `${value.slice(0, 4)}**********${value.slice(-4)}` : '已填写';
  }

  function maskPhone(value) {
    if (!value) return '未填写手机号';
    return value.length === 11 ? `${value.slice(0, 3)}****${value.slice(-4)}` : '已填写';
  }

  function queryActiveTab() {
    return new Promise(resolve => {
      chrome.tabs.query({ active: true, currentWindow: true }, tabs => resolve(tabs[0] || null));
    });
  }

  function queryCurrentWindowId() {
    if (!chrome.windows?.getCurrent) return Promise.resolve(null);
    return new Promise(resolve => {
      chrome.windows.getCurrent(win => resolve(win?.id ?? null));
    });
  }
})(globalThis.JNB = globalThis.JNB || {});
