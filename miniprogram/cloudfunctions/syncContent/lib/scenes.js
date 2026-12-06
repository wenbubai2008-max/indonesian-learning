const { normalize } = require('./cards');

const rules = [
  ['快递物流', 'paket resi kirim kurir ongkir agen gudang ekspedisi pengiriman alamat dikirim mengirim 包裹 快递 运单 派送 仓库 运费'],
  ['网店客服', 'stok pesanan komplain tukar refund toko pelanggan diskon promo ulasan 缺货 订单 换货 退款 顾客'],
  ['付款账单', 'bayar tagihan invoice transfer lunas harga uang pembayaran dibayar 付款 账单 发票 转账 价格'],
  ['办公室', 'rapat kantor atasan laporan meeting rekan_kerja 开会 同事 报告 老板'],
  ['出行', 'ojek macet kereta halte jalan bandara 打车 堵车 火车 车站'],
  ['吃喝', 'makan minum sambal warung pedas kopi sarapan restoran teh goreng dapur minuman makanan nasi rujak 早餐 晚饭 咖啡 饮料 餐厅 辣椒酱'],
  ['学校学习', 'belajar kelas sekolah mahasiswa kampus kuliah guru siswa murid ujian nilai tugas presentasi pelajaran buku membaca latihan 上课 学校 大学 学生 考试 作业 练习'],
  ['家人与生活', 'rumah kamar keluarga ibu ayah anak suami istri orang_tua teman tetangga kos pulang acara tidur 小孩 家人 邻居 丈夫 妻子 睡觉 回家 朋友'],
  ['天气与健康', 'hujan banjir cuaca angin panas klinik dokter rumah_sakit obat sakit kesehatan pasien pusing batuk demam 下雨 天气 诊所 医院 医生 发烧 生病'],
  ['时间与安排', 'besok kemarin minggu malam siang jadwal janji menit tanggal nanti_pagi pagi_ini hari_ini tadi_pagi tadi_siang jam_buka jam_berapa 几点 明天 昨天 下周 周末 今早 上午 约好 时间表'],
  ['公共生活', 'warga pemerintah petugas layanan kebijakan berita masyarakat keamanan surat kartu_izin blokir polisi laporan_resmi dokumen 新闻 市民 政府 政策 派出所 证件 文件 报案'],
  ['请求与确认', 'tolong mohon maaf terima_kasih makasih permisi boleh_minta boleh_saya jangan_lupa coba_cek sudah_benar yakin pastikan ternyata paham gimana maksud kabarin kasih_tahu nggak_apa_apa tentu_saja sebaiknya silakan 请问 麻烦 抱歉 不好意思 谢谢 确认 核对 建议 可以帮 能不能 要不然 原来 怎么办 是什么意思'],
  ['计划与取舍', 'rencana target pilihan memilih putuskan seandainya asalkan kalau_bisa kalau_nggak daripada supaya biar_nggak sempat mumpung perlu harusnya pilih 计划 打算 宁愿 与其 免得 只要 要是 选择 趁着'],
  ['感受与看法', 'senang kesal kecewa sedih takut khawatir marah kaget bingung malu susah tenang untung kayaknya menurutku semoga padahal terkejut senang_banget 难过 开心 生气 害怕 吓一跳 吃惊 担心 放心 倒霉 幸好 为难 感觉 以为 幸亏 看起来']
].map(([scene, words]) => [scene, words.split(' ').map(word => word.replace('_', ' '))]);

function classify(id, cn) {
  const indonesian = ' ' + normalize(id) + ' ';
  const match = rules.find(([, words]) => words.some(word =>
    /^[a-z]/.test(word) ? indonesian.includes(' ' + word + ' ') : cn.includes(word)));
  return match ? match[0] : '其他';
}

module.exports = { classify, scenes: ['全部', ...rules.map(([scene]) => scene), '其他'] };
