// =============================================================
// 云端配置（云函数目录内，部署后可独立于小程序端修改）
// =============================================================
// ---- 私有凭据为什么不写在这里 --------------------------------
// SMTP 授权码 / 管理员激活口令 / 高德 Web 服务 Key 都是**凭据**，
// 明文写进仓库等于把凭据一起交给所有拿到代码的人（课程项目尤其危险）。
// 取值优先级（高 → 低）：
//   1) 云开发控制台「云函数 → 配置 → 环境变量」
//   2) 同目录 config.local.js（本机开发用，已在 .gitignore 里）
//   3) 空值 —— 对应功能优雅降级，不会崩：
//        SMTP_PASS 空 → 教育邮箱入口隐藏（NO_SMTP）
//        ADMIN_PASSCODE 空 → 口令激活关闭（NO_PASSCODE）
//        AMAP_KEY 空 → 定位类 action 报 NO_AMAP_KEY
// ⚠ 部署 gateway 时 config.local.js 必须随函数一起上传，否则线上取到的是空值。
let local = {}
try {
  local = require('./config.local') || {}
} catch (e) {
  // 没有这个文件是正常的：说明凭据走环境变量，或者本来就没配
}
function secret(envName, localKey) {
  const fromEnv = (typeof process !== 'undefined' && process.env && process.env[envName]) || ''
  return fromEnv || (local && local[localKey]) || ''
}

module.exports = {
  // 认证模式：
  //   true  = 演示模式，提交即通过（方便演示，但任何人乱填都能过）
  //   false = 真实核验，走「教育邮箱验证码」或「学生证照片 + 管理员审核」
  AUTO_VERIFY: false,

  // 教育邮箱验证码：发信走 SMTP。以 QQ 邮箱为例：
  //   邮箱设置 → 账户 → 开启 SMTP 服务 → 生成「授权码」（不是登录密码）
  // 留空则前端不显示「教育邮箱验证」入口，只保留人工审核通道。
  // ---- 发信身份（收件学生会看到 from 里的地址，别填私人邮箱）----
  // 三个字段可以分开配：显示名 / 发件地址 / 回信地址。
  // 彻底不暴露私人地址的做法见 lib/mailer.js 顶部注释（专用邮箱 / 事务邮件服务 / 自有域名）。
  // 账号与密码都不进仓库：走环境变量或 config.local.js。
  SMTP: {
    host: local.SMTP_HOST || 'smtp.qq.com',
    port: local.SMTP_PORT || 465,
    user: secret('SMTP_USER', 'SMTP_USER'),
    pass: secret('SMTP_PASS', 'SMTP_PASS'),
    // 发件地址；留空则等于 user（可用，但会暴露登录账号）
    from: secret('SMTP_FROM', 'SMTP_FROM') || secret('SMTP_USER', 'SMTP_USER'),
    // 收件箱里显示的「谁」
    fromName: local.SMTP_FROM_NAME || '青春有局',
    // 可选：学生直接回信时的地址；留空不设 reply-to
    replyTo: secret('SMTP_REPLY_TO', 'SMTP_REPLY_TO')
  },
  // 只允许这些邮箱后缀（教育邮箱）—— 用于「没在下面按学校配置」的兜底校验
  EDU_MAIL_SUFFIX: ['edu.cn', 'edu.hk', 'edu.mo', 'ac.cn'],

  // =============================================================
  // 学校邮箱认证：按学校配置（推荐入口）
  //
  // 为什么按学校配而不是全局放开：邮箱域名是唯一能证明「你确实属于这所学校」
  // 的东西。表里没有的学校无法核验邮箱归属，放开邮箱认证等于放水，
  // 所以那些学校只保留「个人证件认证 + 人工审核」这条路。
  //
  // 键 = 学校全称（要和 data/schools.js 里一致），值 = 允许的邮箱域名。
  // 加学校就往这里加一行，改完重新部署云函数；前端的「学校邮箱认证」入口
  // 会自动跟着出现/消失，不用改小程序端。
  // =============================================================
  EDU_SCHOOL_MAIL: {
    '清华大学': ['tsinghua.edu.cn'],
    '北京大学': ['pku.edu.cn'],
    '中国人民大学': ['ruc.edu.cn'],
    '北京航空航天大学': ['buaa.edu.cn'],
    '北京理工大学': ['bit.edu.cn'],
    '北京师范大学': ['bnu.edu.cn'],
    '中国农业大学': ['cau.edu.cn'],
    '中央民族大学': ['muc.edu.cn'],
    '北京交通大学': ['bjtu.edu.cn'],
    '北京工业大学': ['bjut.edu.cn'],
    '北京科技大学': ['ustb.edu.cn'],
    '北京化工大学': ['buct.edu.cn'],
    '北京邮电大学': ['bupt.edu.cn'],
    '北京林业大学': ['bjfu.edu.cn'],
    '北京中医药大学': ['bucm.edu.cn'],
    '北京外国语大学': ['bfsu.edu.cn'],
    '中国传媒大学': ['cuc.edu.cn'],
    '中央财经大学': ['cufe.edu.cn'],
    '对外经济贸易大学': ['uibe.edu.cn'],
    '北京体育大学': ['bsu.edu.cn'],
    '中央音乐学院': ['ccom.edu.cn'],
    '中央美术学院': ['cafa.edu.cn'],
    '中央戏剧学院': ['chntheatre.edu.cn'],
    '中国政法大学': ['cupl.edu.cn'],
    '华北电力大学': ['ncepu.edu.cn'],
    '中国矿业大学（北京）': ['cumtb.edu.cn'],
    '中国石油大学（北京）': ['cup.edu.cn'],
    '中国地质大学（北京）': ['cugb.edu.cn'],
    '首都师范大学': ['cnu.edu.cn'],
    '首都医科大学': ['ccmu.edu.cn'],
    '北京语言大学': ['blcu.edu.cn'],
    '外交学院': ['cfau.edu.cn'],
    '中国人民公安大学': ['ppsuc.edu.cn'],
    '北京电影学院': ['bfa.edu.cn'],
    '北京舞蹈学院': ['bda.edu.cn'],
    '中国音乐学院': ['ccmusic.edu.cn'],
    '北京第二外国语学院': ['bisu.edu.cn'],
    '首都经济贸易大学': ['cueb.edu.cn'],
    '北京工商大学': ['btbu.edu.cn'],
    '北方工业大学': ['ncut.edu.cn'],
    '北京信息科技大学': ['bistu.edu.cn'],
    '北京建筑大学': ['bucea.edu.cn'],
    '北京联合大学': ['buu.edu.cn'],
    '复旦大学': ['fudan.edu.cn'],
    '上海交通大学': ['sjtu.edu.cn'],
    '同济大学': ['tongji.edu.cn'],
    '华东师范大学': ['ecnu.edu.cn'],
    '华东理工大学': ['ecust.edu.cn'],
    '东华大学': ['dhu.edu.cn'],
    '上海外国语大学': ['shisu.edu.cn'],
    '上海财经大学': ['sufe.edu.cn'],
    '上海大学': ['shu.edu.cn'],
    '上海理工大学': ['usst.edu.cn'],
    '上海师范大学': ['shnu.edu.cn'],
    '华东政法大学': ['ecupl.edu.cn'],
    '上海海事大学': ['shmtu.edu.cn'],
    '上海中医药大学': ['shutcm.edu.cn'],
    '上海音乐学院': ['shcmusic.edu.cn'],
    '上海戏剧学院': ['sta.edu.cn'],
    '上海体育学院': ['sus.edu.cn'],
    '上海对外经贸大学': ['suibe.edu.cn'],
    '上海电力大学': ['shiep.edu.cn'],
    '上海工程技术大学': ['sues.edu.cn'],
    '南开大学': ['nankai.edu.cn'],
    '天津大学': ['tju.edu.cn'],
    '天津医科大学': ['tmu.edu.cn'],
    '天津工业大学': ['tiangong.edu.cn'],
    '天津师范大学': ['tjnu.edu.cn'],
    '天津财经大学': ['tjufe.edu.cn'],
    '天津科技大学': ['tust.edu.cn'],
    '天津理工大学': ['tjut.edu.cn'],
    '中国民航大学': ['cauc.edu.cn'],
    '重庆大学': ['cqu.edu.cn'],
    '西南大学': ['swu.edu.cn'],
    '西南政法大学': ['swupl.edu.cn'],
    '重庆邮电大学': ['cqupt.edu.cn'],
    '重庆师范大学': ['cqnu.edu.cn'],
    '中山大学': ['sysu.edu.cn'],
    '华南理工大学': ['scut.edu.cn'],
    '暨南大学': ['jnu.edu.cn'],
    '华南师范大学': ['scnu.edu.cn'],
    '华南农业大学': ['scau.edu.cn'],
    '广州中医药大学': ['gzucm.edu.cn'],
    '广东工业大学': ['gdut.edu.cn'],
    '广东外语外贸大学': ['gdufs.edu.cn'],
    '广州大学': ['gzhu.edu.cn'],
    '南方医科大学': ['smu.edu.cn'],
    '广州美术学院': ['gzarts.edu.cn'],
    '星海音乐学院': ['xhcom.edu.cn'],
    '深圳大学': ['szu.edu.cn'],
    '南方科技大学': ['sustech.edu.cn'],
    '汕头大学': ['stu.edu.cn'],
    '广东海洋大学': ['gdou.edu.cn'],
    '南京大学': ['nju.edu.cn'],
    '东南大学': ['seu.edu.cn'],
    '南京航空航天大学': ['nuaa.edu.cn'],
    '南京理工大学': ['njust.edu.cn'],
    '河海大学': ['hhu.edu.cn'],
    '南京农业大学': ['njau.edu.cn'],
    '中国药科大学': ['cpu.edu.cn'],
    '南京师范大学': ['njnu.edu.cn'],
    '南京邮电大学': ['njupt.edu.cn'],
    '南京林业大学': ['njfu.edu.cn'],
    '南京信息工程大学': ['nuist.edu.cn'],
    '南京中医药大学': ['njucm.edu.cn'],
    '南京审计大学': ['nau.edu.cn'],
    '南京财经大学': ['nufe.edu.cn'],
    '南京工业大学': ['njtech.edu.cn'],
    '江苏大学': ['ujs.edu.cn'],
    '苏州大学': ['suda.edu.cn'],
    '江南大学': ['jiangnan.edu.cn'],
    '中国矿业大学': ['cumt.edu.cn'],
    '扬州大学': ['yzu.edu.cn'],
    '浙江大学': ['zju.edu.cn'],
    '中国美术学院': ['caa.edu.cn'],
    '浙江工业大学': ['zjut.edu.cn'],
    '浙江师范大学': ['zjnu.edu.cn'],
    '杭州电子科技大学': ['hdu.edu.cn'],
    '浙江理工大学': ['zstu.edu.cn'],
    '浙江工商大学': ['zjgsu.edu.cn'],
    '中国计量大学': ['cjlu.edu.cn'],
    '宁波大学': ['nbu.edu.cn'],
    '温州医科大学': ['wmu.edu.cn'],
    '武汉大学': ['whu.edu.cn'],
    '华中科技大学': ['hust.edu.cn'],
    '中国地质大学（武汉）': ['cug.edu.cn'],
    '武汉理工大学': ['whut.edu.cn'],
    '华中师范大学': ['ccnu.edu.cn'],
    '华中农业大学': ['hzau.edu.cn'],
    '中南财经政法大学': ['zuel.edu.cn'],
    '湖北大学': ['hubu.edu.cn'],
    '武汉科技大学': ['wust.edu.cn'],
    '中南民族大学': ['scuec.edu.cn'],
    '国防科技大学': ['nudt.edu.cn'],
    '湖南大学': ['hnu.edu.cn'],
    '湖南师范大学': ['hunnu.edu.cn'],
    '湘潭大学': ['xtu.edu.cn'],
    '长沙理工大学': ['csust.edu.cn'],
    '四川大学': ['scu.edu.cn'],
    '电子科技大学': ['uestc.edu.cn'],
    '西南交通大学': ['swjtu.edu.cn'],
    '西南财经大学': ['swufe.edu.cn'],
    '四川农业大学': ['sicau.edu.cn'],
    '成都理工大学': ['cdut.edu.cn'],
    '西南石油大学': ['swpu.edu.cn'],
    '四川师范大学': ['sicnu.edu.cn'],
    '成都中医药大学': ['cdutcm.edu.cn'],
    '西安交通大学': ['xjtu.edu.cn'],
    '西北工业大学': ['nwpu.edu.cn'],
    '西安电子科技大学': ['xidian.edu.cn'],
    '长安大学': ['chd.edu.cn'],
    '陕西师范大学': ['snnu.edu.cn'],
    '西北大学': ['nwu.edu.cn'],
    '西北农林科技大学': ['nwafu.edu.cn'],
    '西安建筑科技大学': ['xauat.edu.cn'],
    '西安理工大学': ['xaut.edu.cn'],
    '西安外国语大学': ['xisu.edu.cn'],
    '西安美术学院': ['xafa.edu.cn'],
    '山东大学': ['sdu.edu.cn'],
    '中国海洋大学': ['ouc.edu.cn'],
    '中国石油大学（华东）': ['upc.edu.cn'],
    '山东师范大学': ['sdnu.edu.cn'],
    '青岛大学': ['qdu.edu.cn'],
    '山东科技大学': ['sdust.edu.cn'],
    '济南大学': ['ujn.edu.cn'],
    '郑州大学': ['zzu.edu.cn'],
    '河南大学': ['henu.edu.cn'],
    '河南师范大学': ['htu.edu.cn'],
    '河南理工大学': ['hpu.edu.cn'],
    '河北工业大学': ['hebut.edu.cn'],
    '燕山大学': ['ysu.edu.cn'],
    '河北大学': ['hbu.edu.cn'],
    '河北师范大学': ['hebtu.edu.cn'],
    '哈尔滨工业大学': ['hit.edu.cn'],
    '哈尔滨工程大学': ['hrbeu.edu.cn'],
    '东北林业大学': ['nefu.edu.cn'],
    '东北农业大学': ['neau.edu.cn'],
    '黑龙江大学': ['hlju.edu.cn'],
    '哈尔滨理工大学': ['hrbust.edu.cn'],
    '吉林大学': ['jlu.edu.cn'],
    '东北师范大学': ['nenu.edu.cn'],
    '延边大学': ['ybu.edu.cn'],
    '长春理工大学': ['cust.edu.cn'],
    '东北电力大学': ['neepu.edu.cn'],
    '大连理工大学': ['dlut.edu.cn'],
    '东北大学': ['neu.edu.cn'],
    '辽宁大学': ['lnu.edu.cn'],
    '大连海事大学': ['dlmu.edu.cn'],
    '东北财经大学': ['dufe.edu.cn'],
    '中国医科大学': ['cmu.edu.cn'],
    '沈阳工业大学': ['sut.edu.cn'],
    '中国科学技术大学': ['ustc.edu.cn'],
    '合肥工业大学': ['hfut.edu.cn'],
    '安徽大学': ['ahu.edu.cn'],
    '安徽师范大学': ['ahnu.edu.cn'],
    '安徽医科大学': ['ahmu.edu.cn'],
    '厦门大学': ['xmu.edu.cn'],
    '福州大学': ['fzu.edu.cn'],
    '福建师范大学': ['fjnu.edu.cn'],
    '华侨大学': ['hqu.edu.cn'],
    '福建农林大学': ['fafu.edu.cn'],
    '南昌大学': ['ncu.edu.cn'],
    '江西财经大学': ['jxufe.edu.cn'],
    '江西师范大学': ['jxnu.edu.cn'],
    '华东交通大学': ['ecjtu.edu.cn'],
    '云南大学': ['ynu.edu.cn'],
    '昆明理工大学': ['kmust.edu.cn'],
    '云南师范大学': ['ynnu.edu.cn'],
    '贵州大学': ['gzu.edu.cn'],
    '贵州师范大学': ['gznu.edu.cn'],
    '广西大学': ['gxu.edu.cn'],
    '广西师范大学': ['gxnu.edu.cn'],
    '桂林电子科技大学': ['guet.edu.cn'],
    '海南大学': ['hainanu.edu.cn'],
    '海南师范大学': ['hainnu.edu.cn'],
    '兰州大学': ['lzu.edu.cn'],
    '西北师范大学': ['nwnu.edu.cn'],
    '兰州交通大学': ['lzjtu.edu.cn'],
    '宁夏大学': ['nxu.edu.cn'],
    '青海大学': ['qhu.edu.cn'],
    '新疆大学': ['xju.edu.cn'],
    '石河子大学': ['shzu.edu.cn'],
    '西藏大学': ['utibet.edu.cn'],
    '内蒙古大学': ['imu.edu.cn'],
    '山西大学': ['sxu.edu.cn'],
    '太原理工大学': ['tyut.edu.cn'],
    '中北大学': ['nuc.edu.cn'],
    '重庆交通大学': ['cqjtu.edu.cn'],
    '四川外国语大学': ['sisu.edu.cn'],
    '四川美术学院': ['scfai.edu.cn'],
    '鲁迅美术学院': ['lumei.edu.cn']
  },

  // 教育邮箱验证通过后是否直接放行（false = 仍然要管理员人工复核）
  //
  // 注意：true 意味着「只要你能收到这个学校域名邮箱的验证码就直接通过认证」。
  //       这在校园场景是合理的（能收信 = 你确实拥有该邮箱），
  //       但姓名/学号本身没有被任何外部权威核对过 —— 所以 lib/studentno.js
  //       会在写入前做一次形态 + 邮箱账号交叉校验，把「随手乱填」挡掉。
  EDU_AUTO_PASS: true,

  // =============================================================
  // 学号格式规则（可选，按学校配置）
  //
  // ⚠ 这里**故意是空的**，不要期待「网上一份覆盖所有大学的正则表」——
  //   各校学号编码规则年年变，没有权威公开数据集，抄错的正则会把真实学生挡在门外。
  //   真正免费又可靠的信号是「教育邮箱账号名」：很多学校就是「学号@学校域名」，
  //   lib/studentno.js 会自动拿它和用户填的学号交叉核对。
  //
  //   如果确实查证了某所学校的规则（比如看了它教务处/学生证样例），再加进来：
  //     '清华大学': /^\d{10}$/,
  //     '中国传媒大学': /^[A-Z]\d{8}$/,
  //   加了之后对该校**严格生效**（不匹配直接拒绝），没配的学校只走通用校验。
  // =============================================================
  EDU_STUDENT_NO: {},
  // 验证码有效期 / 重发间隔（毫秒）
  CODE_TTL: 10 * 60 * 1000,
  CODE_RESEND_GAP: 60 * 1000,

  // =============================================================
  // 玩法分类白名单
  //
  // 两处会用：publish 用它校验 type（在 router.js 的声明式 schema 里），
  // list 用它过滤非法的 type 参数。
  // 放在 config 里是为了让「校验规则」和「分类清单」只有一个来源 ——
  // 之前它是 actions/activity.js 里的模块级常量，schema 想用就得再抄一份。
  //
  // ⚠ 前端 miniprogram-1/config.js 里有一份镜像（负责显示分类选择器）。
  //   加一类玩法要**两边一起加**：前端负责显示，这里负责放行。
  // =============================================================
  ACT_TYPES: ['script', 'escape', 'esports', 'sport', 'meal', 'travel', 'study', 'other'],

  // ---- 订阅消息模板 ID（mp.weixin.qq.com → 功能 → 订阅消息 申请后填入，不填则仅站内通知）----
  // 字段名规则：编号 = 关键词在模板中的位置，前缀 = 关键词类型。
  // 两个模板都按【活动名称(文本) / 活动时间(时间) / 备注(文本)】的顺序配关键词，
  // 所以字段名是 thing1 / time2 / thing3。
  //   TMPL_JOIN  = 「报名成功通知」→ 发给报名者
  //   TMPL_GROUP = 「报名结果通知」→ 发给发布者与全部参与者
  // 注意：不要用「报名结果」这类枚举关键词，它的值只能是微信预审过的固定值。
  TMPL_JOIN: 'KU5lKr51iuLjgbse99UXt5m5V6Va5MxKEc93LJrU7tI',
  TMPL_GROUP: 'K9Y3ck1Mv4O8QeMrx1HSw_d6jwEwU7EpnjkMvYNPS2I',

  // ---- 管理员 ----
  // 超级管理员 openid 白名单（不受口令影响，且无法被撤销）
  ADMINS: [],
  // 普通管理员激活口令：在「我的 → 管理中心」输入即可成为管理员。
  // 建议改成只有你们小组知道的值；留空则关闭口令激活。
  // 口令本身在 config.local.js / 环境变量里，见文件顶部说明
  ADMIN_PASSCODE: secret('ADMIN_PASSCODE', 'ADMIN_PASSCODE'),

  // ---- 高德地图 ----
  // 「Web服务」类型的 Key（不是小程序 Key）。所有高德调用都在云函数里发起，
  // 所以这把 Key 不会下发到小程序端；换 Key 只需改这里并重新部署云函数。
  // 申请：https://console.amap.com/dev/key/app → 新建应用 → 添加 Key → 服务平台选「Web服务」
  AMAP_KEY: secret('AMAP_KEY', 'AMAP_KEY')
}
