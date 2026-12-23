(function (JNB) {
  const activeBank = JNB.detectBankByHost(window.location.hostname);
  const activeForm = activeBank ? JNB.getBankForm(activeBank.key) : null;
  let selectionRun = 0;

  if (!activeBank || !activeForm) return;

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action !== 'fillAppointment') return false;

    if (request.bankKey !== activeBank.key) {
      sendResponse({ success: false, message: '当前页面银行和选择的银行不匹配。' });
      return false;
    }

    if (!request.profile) {
      sendResponse({ success: false, message: '没有收到预约资料。' });
      return false;
    }

    const runId = ++selectionRun;
    const ctx = {
      bank: activeBank,
      runId,
      isCurrentRun: () => selectionRun === runId,
      showStatus: (message, type) => JNB.dom.showPageStatus(activeBank.label, message, type)
    };

    Promise.resolve(activeForm.fill(request.profile, ctx))
      .then(sendResponse)
      .catch(() => sendResponse({ success: false, message: '回填过程中发生错误，请检查银行页面后重试。' }));
    return true;
  });
})(globalThis.JNB = globalThis.JNB || {});
