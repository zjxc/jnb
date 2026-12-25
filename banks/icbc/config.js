/*
 * 工商银行（南通）配置与网点目录。
 * 拿到当年度公告附件后，只需更新这里的 branches 数组或页面选择器。
 */
(function (JNB) {
  JNB.registerBank({
    key: 'icbc',
    label: '工商银行',
    hosts: ['jnb.icbc.com.cn', 'static.jnb.icbc.com.cn'],
    links: [
      {
        label: '工商银行',
        url: 'https://static.jnb.icbc.com.cn/ICBC/ICBCCOIN/roccentryPC.html'
      }
    ],
    region: {
      province: '江苏省',
      city: '南通市'
    },
    selectors: {
      name: ['#custName'],
      idCard: ['#paperNum'],
      phone: ['#mobileno'],
      branch: ['#bankSite'],
      quantity: ['#exchangeQuanlity'],
      date: ['#exchangeTime'],
      captchaInput: [
        '#picCode',
        '#verifyCode',
        '#imgCode',
        '#captcha',
        'input[placeholder*="图形验证码"]',
        'input[placeholder*="附加码"]'
      ],
      captchaImage: [
        '#picCodeImg',
        '#verifyImg',
        '#captchaImg',
        'img[src*="captcha" i]',
        'img[src*="verify" i]',
        'img[src*="code" i]'
      ]
    },
    branches: [
      { district: '崇川区', name: '南通分行营业部营业室' },
      { district: '崇川区', name: '南通人民路支行' },
      { district: '崇川区', name: '南通港闸支行营业室' },
      { district: '经济技术开发区', name: '南通经济技术开发区支行营业室' },
      { district: '如东县', name: '南通如东支行营业室' },
      { district: '海安市', name: '南通海安支行营业室' },
      { district: '海门区', name: '南通海门支行营业室' },
      { district: '通州区', name: '南通通州支行营业室' },
      { district: '如皋市', name: '南通如皋支行营业室' },
      { district: '启东市', name: '南通启东城中支行' }
    ]
  });
})(globalThis.JNB = globalThis.JNB || {});
