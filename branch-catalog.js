/*
 * 南通预约兑换网点目录。
 * 这是可替换的数据文件。拿到银行当年度公告附件后，只需更新这里的 branches 数组。
 * 资料页同时保留“列表外网点（手动输入）”，应对银行临时调整名称。
 */
const BRANCH_CATALOG = {
  icbc: {
    label: '工商银行',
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
  },
  bankcomm: {
    label: '交通银行',
    // 交行 2027 年网点及额度信息表，南通分行全部六个预约兑换网点。
    province: '江苏省',
    city: '南通市',
    division: '南通分行',
    branches: [
      { district: '崇川区', name: '南通分行营业部', address: '江苏省南通市崇川区人民中路78号' },
      { district: '崇川区', name: '南通城东支行', address: '江苏省南通市崇川区工农路226号' },
      { district: '通州区', name: '南通通州支行', address: '江苏省南通市通州区建设路80号' },
      { district: '海门区', name: '南通海门支行', address: '江苏省南通市海门区海门街道解放中路93号' },
      { district: '如皋市', name: '南通如皋支行', address: '江苏省南通市如皋市如城街道海阳南路300号' },
      { district: '海安市', name: '南通海安支行', address: '江苏省南通市海安市中坝南路2号' }
    ]
  },
  psbc: {
    label: '邮储银行',
    branches: [
      { district: '崇川区', name: '南通市姚港路支行' },
      { district: '崇川区', name: '南通市人民西路支行' },
      { district: '南通经济技术开发区', name: '南通市开发区支行' },
      { district: '通州区', name: '南通市通州区支行' },
      { district: '通州区', name: '南通市建设路支行' },
      { district: '海门区', name: '南通市海门区支行' },
      { district: '海门区', name: '南通市城南支行' },
      { district: '海安市', name: '海安市宁海路支行' },
      { district: '海安市', name: '海安市墩头支行' },
      { district: '如皋市', name: '如皋市钟楼支行' },
      { district: '如皋市', name: '如皋市支行' },
      { district: '如东县', name: '如东县支行' },
      { district: '如东县', name: '如东县马塘镇支行' },
      { district: '启东市', name: '启东市紫薇支行' },
      { district: '启东市', name: '启东市吕四镇支行' }
    ]
  },
  hxb: {
    label: '华夏银行',
    branches: [
      { district: '崇川区', name: '南通分行营业部' },
      { district: '海门区', name: '海门支行' },
      { district: '通州区', name: '通州支行' },
      { district: '如皋市', name: '南通如皋支行' }
    ]
  }
};
