(function (JNB) {
  const storage = JNB.storage;

  const elements = {
    form: document.getElementById('profileForm'),
    title: document.getElementById('dialogTitle'),
    userName: document.getElementById('userName'),
    idCard: document.getElementById('idCard'),
    phone: document.getElementById('phone'),
    district: document.getElementById('district'),
    appointmentQuantity: document.getElementById('appointmentQuantity'),
    appointmentDate: document.getElementById('appointmentDate'),
    branchFields: document.getElementById('branchFields'),
    branches: Object.create(null),
    formError: document.getElementById('formError'),
    cancelEdit: document.getElementById('cancelEdit'),
    closeEditor: document.getElementById('closeEditor')
  };

  const parameters = new URLSearchParams(window.location.search);
  const mode = parameters.get('mode') === 'edit' ? 'edit' : 'add';
  const profileId = parameters.get('id');
  let preservedLegacyBranch = '';
  let preservedExtraBranches = {};

  document.addEventListener('DOMContentLoaded', initialize);

  async function initialize() {
    elements.title.textContent = mode === 'edit' ? '编辑预约资料' : '添加预约资料';

    renderBranchCatalog();

    const result = await storage.get('profiles');
    const profiles = Array.isArray(result.profiles) ? result.profiles : [];
    if (mode === 'edit') loadProfile(profiles);

    for (const [, controls] of getBranchControls()) {
      controls.select.addEventListener('change', () => updateCustomVisibility(controls));
    }

    elements.form.addEventListener('submit', saveProfile);
    elements.cancelEdit.addEventListener('click', () => window.close());
    elements.closeEditor.addEventListener('click', () => window.close());
  }

  function renderBranchCatalog() {
    elements.branchFields.replaceChildren();
    elements.branches = Object.create(null);

    for (const bank of JNB.listBanks()) {
      const groupLabel = document.createElement('label');
      groupLabel.className = 'input-group';

      const title = document.createElement('span');
      title.textContent = bank.label;

      const select = document.createElement('select');
      select.id = `branch-${bank.key}`;
      select.dataset.bankKey = bank.key;

      const custom = document.createElement('input');
      custom.id = `branch-${bank.key}-custom`;
      custom.className = 'custom-branch';
      custom.type = 'text';
      custom.autocomplete = 'off';
      custom.placeholder = '填写预约页面显示的网点名称';
      custom.hidden = true;

      addOption(select, '', `请选择${bank.label}网点`);

      const groups = new Map();
      for (const branch of bank.branches) {
        if (!groups.has(branch.district)) groups.set(branch.district, []);
        groups.get(branch.district).push(branch);
      }

      for (const [district, branches] of groups) {
        const group = document.createElement('optgroup');
        group.label = district;
        for (const branch of branches) {
          const option = document.createElement('option');
          option.value = branch.name;
          option.textContent = branch.name;
          if (branch.address) option.title = branch.address;
          group.append(option);
        }
        select.append(group);
      }

      addOption(select, '__custom__', '列表外网点（手动输入）');

      groupLabel.append(title, select, custom);
      elements.branchFields.append(groupLabel);

      const controls = { select, custom };
      elements.branches[bank.key] = controls;
      updateCustomVisibility(controls);
    }
  }

  function loadProfile(profiles) {
    const profile = profiles.find(item => item.id === profileId);
    if (!profile) {
      elements.formError.textContent = '找不到这条预约资料。';
      return;
    }

    elements.userName.value = profile.userName || '';
    elements.idCard.value = profile.idCard || '';
    elements.phone.value = profile.phone || '';
    elements.district.value = profile.district || '';
    elements.appointmentQuantity.value = profile.appointmentQuantity || 10;
    elements.appointmentDate.value = profile.appointmentDate || '';
    preservedLegacyBranch = profile.legacyBranch || profile.appointmentBranch || '';
    preservedExtraBranches = {};

    const knownKeys = new Set(JNB.listBanks().map(bank => bank.key));
    if (profile.branches && typeof profile.branches === 'object') {
      for (const [key, value] of Object.entries(profile.branches)) {
        if (!knownKeys.has(key) && typeof value === 'string') {
          preservedExtraBranches[key] = value.trim();
        }
      }
    }

    for (const [bankKey, controls] of getBranchControls()) {
      setBranchValue(controls, profile.branches?.[bankKey] || '');
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    elements.formError.textContent = '';

    const profile = {
      id: profileId || createProfileId(),
      userName: elements.userName.value.trim(),
      idCard: elements.idCard.value.trim().toUpperCase(),
      phone: elements.phone.value.trim(),
      district: elements.district.value.trim(),
      appointmentQuantity: Number(elements.appointmentQuantity.value),
      appointmentDate: elements.appointmentDate.value,
      branches: {
        ...preservedExtraBranches,
        ...Object.fromEntries(getBranchControls().map(([bankKey, controls]) => [
          bankKey,
          getBranchValue(controls)
        ]))
      },
      legacyBranch: preservedLegacyBranch
    };

    const validationMessage = validateProfile(profile);
    if (validationMessage) {
      elements.formError.textContent = validationMessage;
      return;
    }

    const result = await storage.get('profiles');
    const profiles = Array.isArray(result.profiles) ? result.profiles : [];
    const duplicate = profiles.find(item => item.idCard === profile.idCard && item.id !== profile.id);
    if (duplicate) {
      elements.formError.textContent = '这张身份证已经保存在另一条资料中。';
      return;
    }

    const existingIndex = profiles.findIndex(item => item.id === profile.id);
    if (existingIndex >= 0) profiles[existingIndex] = profile;
    else profiles.push(profile);

    await storage.set({ profiles, selectedProfileId: profile.id });
    window.close();
  }

  function getBranchControls() {
    return JNB.listBanks().map(bank => [bank.key, elements.branches[bank.key]]);
  }

  function setBranchValue(controls, value) {
    const branchName = String(value || '').trim();
    const optionExists = [...controls.select.options].some(option => option.value === branchName);

    if (!branchName) {
      controls.select.value = '';
      controls.custom.value = '';
    } else if (optionExists) {
      controls.select.value = branchName;
      controls.custom.value = '';
    } else {
      controls.select.value = '__custom__';
      controls.custom.value = branchName;
    }
    updateCustomVisibility(controls);
  }

  function getBranchValue(controls) {
    return controls.select.value === '__custom__'
      ? controls.custom.value.trim()
      : controls.select.value.trim();
  }

  function updateCustomVisibility(controls) {
    const isCustom = controls.select.value === '__custom__';
    controls.custom.hidden = !isCustom;
    controls.custom.required = isCustom;
  }

  function addOption(select, value, label) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.append(option);
  }

  function validateProfile(profile) {
    if (!profile.userName || !profile.idCard || !profile.phone) {
      return '请填写姓名、身份证号和手机号。';
    }
    if (!isValidChineseId(profile.idCard)) {
      return '请输入有效的 18 位第二代居民身份证号。';
    }
    if (!/^1[3-9]\d{9}$/.test(profile.phone)) {
      return '请输入有效的 11 位手机号。';
    }
    if (!Number.isInteger(profile.appointmentQuantity) || profile.appointmentQuantity < 1 || profile.appointmentQuantity > 10) {
      return '预约数量请填写 1 到 10 之间的整数。';
    }
    if (profile.appointmentDate && (profile.appointmentDate < '2027-01-05' || profile.appointmentDate > '2027-01-11')) {
      return '兑换日期请选择 2027 年 1 月 5 日至 1 月 11 日之间的日期。';
    }
    return '';
  }

  function isValidChineseId(idCard) {
    if (!/^\d{17}[\dX]$/.test(idCard)) return false;

    const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
    const checkCodes = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'];
    const weightedSum = [...idCard.slice(0, 17)].reduce(
      (sum, digit, index) => sum + Number(digit) * weights[index],
      0
    );

    return checkCodes[weightedSum % 11] === idCard[17];
  }

  function createProfileId() {
    return `profile-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  }
})(globalThis.JNB = globalThis.JNB || {});
