/*
 * 交通银行（南通）配置与网点目录。
 * 依据交行 2027 年网点及额度信息表，收录南通分行全部六个预约兑换网点。
 */
(function (JNB) {
  JNB.registerBank({
    key: 'bankcomm',
    label: '交通银行',
    hosts: ['apply.95559.com.cn'],
    links: [
      {
        label: '交通银行',
        url: 'https://apply.95559.com.cn/personbank/commemorativeOrderCoins/index.html#/order'
      }
    ],
    region: {
      province: '江苏省',
      city: '南通市',
      division: '南通分行'
    },
    selectors: {
      name: ['.rarewords-input input[role="textbox"]'],
      province: [
        'input[placeholder*="请选择分行"]',
        'input[placeholder*="分行"]'
      ],
      branch: [
        'input[placeholder*="请选择预约兑换的网点"]',
        'input[placeholder*="预约兑换的网点"]',
        'input[placeholder*="网点"]',
        'input[placeholder*="支行"]'
      ],
      quantity: [
        'input[placeholder*="预约数量"]',
        'input[name*="quantity" i]',
        'input[id*="quantity" i]'
      ],
      date: [
        'input[placeholder*="兑换日期"]',
        'input[type="date"]'
      ],
      captchaInput: [
        'input[placeholder*="附加码"]',
        'input[placeholder*="图形验证码"]',
        'input[name*="captcha" i]',
        'input[id*="captcha" i]'
      ],
      captchaImage: [
        '.el-form-item img[src*="captcha" i]',
        '.el-form-item img[src*="code" i]',
        '.el-form-item img[src*="verify" i]',
        '.el-form-item img[src^="data:image/"]'
      ]
    },
    branches: [
      { district: '崇川区', name: '南通分行营业部', address: '江苏省南通市崇川区人民中路78号' },
      { district: '崇川区', name: '南通城东支行', address: '江苏省南通市崇川区工农路226号' },
      { district: '通州区', name: '南通通州支行', address: '江苏省南通市通州区建设路80号' },
      { district: '海门区', name: '南通海门支行', address: '江苏省南通市海门区海门街道解放中路93号' },
      { district: '如皋市', name: '南通如皋支行', address: '江苏省南通市如皋市如城街道海阳南路300号' },
      { district: '海安市', name: '南通海安支行', address: '江苏省南通市海安市中坝南路2号' }
    ]
  });
})(globalThis.JNB = globalThis.JNB || {});
