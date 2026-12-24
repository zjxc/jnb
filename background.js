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
