import * as XLSX from 'xlsx'
import * as fs from 'node:fs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

XLSX.set_fs(fs)

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'public', 'samples')
mkdirSync(outDir, { recursive: true })

function writeXlsx(filename, sheets) {
  const workbook = XLSX.utils.book_new()
  for (const sheet of sheets) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(sheet.rows), sheet.name)
  }
  XLSX.writeFile(workbook, join(outDir, filename))
}

writeXlsx('douyin-sales.xlsx', [
  {
    name: '说明',
    rows: [['本表为说明'], ['请从“售卖明细”工作表开始分析，勿修改表头。']],
  },
  {
    name: '售卖明细',
    rows: [
      [
        '所属订单ID',
        '子订单ID',
        '券码状态',
        '核销时间',
        '订单实收',
        '售卖金额',
        '商家货款出资补贴',
        '商品实付',
        '平台补贴',
        '软件服务费',
        '软件服务费率',
        '达人佣金',
        '增量宝佣金',
        '带货角色',
        '成交渠道',
        '商品名称',
        '下单时间',
        '券码',
      ],
      [
        '6912345678901234567',
        '7112345678901234567',
        '已核销',
        '2026-12-03 12:20:00',
        24.12,
        28,
        0,
        28,
        0.84,
        1.68,
        0.06,
        2.24,
        0,
        '达人',
        '短视频',
        '燕麦拿铁',
        '2026-12-01 09:10:00',
        '8812345678901234567',
      ],
      [
        '6912345678901234568',
        '7112345678901234568',
        '待核销',
        '',
        0,
        32,
        0,
        32,
        0,
        0,
        0.06,
        0,
        0,
        '商家自播',
        '团购页',
        '巴斯克芝士蛋糕',
        '2026-12-04 18:02:00',
        '8812345678901234568',
      ],
      ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ],
  },
])

writeXlsx('meituan-settlement.xlsx', [
  {
    name: '团购收益明细',
    rows: [
      [
        '券号',
        '门店城市',
        '美团门店名称',
        '业务',
        '业务类型',
        '流水类型',
        '原价',
        '售价',
        '商家承担促销费',
        '服务费',
        '商家承担退款',
        '商家应得',
        '结算状态',
        '付款状态',
        '消费时间',
        '收款账号',
        '项目名称',
      ],
      ['9912345678901234567', '上海', '巷口烘焙研究所', '到店餐饮', '团购', '消费', 120, 98, 8, 7.84, 0, 86.16, '已结算', '已付款', '2026-12-06 15:00:00', '6222****8899', '周末双人下午茶'],
      ['9912345678901234568', '上海', '巷口烘焙研究所', '到店餐饮', '团购', '退款', 36, 28, 2, 2.24, 3.76, 0, '已结算', '已退款', '2026-12-08 11:00:00', '6222****8899', '燕麦拿铁'],
    ],
  },
])

writeXlsx('redemption.xlsx', [
  {
    name: '核销明细',
    rows: [
      ['券码', '券ID', '核销记录ID', '套餐ID', '套餐名称', '售价(元)', '核销时间', '状态'],
      ['88111', 'C01', 'R01', 'P01', '黄油可颂', 16, '2026-12-02 10:00:00', '已核销'],
      ['88112', 'C02', 'R02', 'P02', '咖啡次卡·10次', 198, '2026-12-05 09:30:00', '已核销'],
    ],
  },
])

writeXlsx('xiaohongshu.xlsx', [
  {
    name: '订单',
    rows: [
      ['订单号', '商品名称', '实付金额', '支付金额', '核销时间', '订单状态', '店铺名称'],
      ['XHS10001', '巷口燕麦拿铁', 2800, 2800, '2026-12-07 13:00:00', '已核销', '巷口烘焙研究所'],
      ['XHS10002', '巴斯克蛋糕', 3200, 3200, '', '待核销', '巷口烘焙研究所'],
    ],
  },
])

writeFileSync(
  join(outDir, 'adspend.csv'),
  '平台,月份,推广花费\n美团推广通,2026-12,1720\n巨量本地推,2026-12,1980\n小红书聚光,2026-12,860\n',
)

console.log('Sample files written to public/samples')
