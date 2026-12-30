// =============================================================
// 数据库 schema 单一来源（纯常量，不 require 任何 SDK）
//
// 为什么单独拆出来：网关（gateway/lib/db.js）、离线迁移脚本
// （_tools/migrate-db.js）、索引/字段自检（_tools/db-schema.js）与
// DATABASE.md 都要引用同一份集合名 / 索引 / 字段约束，避免「文档写 11 个、
// 代码里只用了 10 个」这种对不上。
//
// 注意：云开发是文档型数据库，没有 DDL / 外键 / 唯一约束。这里的
// INDEXES / CONSTRAINTS 是**声明式约定 + 控制台建索引/校验清单**，
// 真正的不变量仍由 actions 的事务与逻辑校验保证。
// =============================================================

// 11 个集合：旧 10 个里删掉 verifies，新增 activity_participants 与 verifications
const COLLECTIONS = {
  USERS: 'users',
  ACTIVITIES: 'activities',
  ACTIVITY_PARTICIPANTS: 'activity_participants',
  MESSAGES: 'messages',
  SCHOOLS: 'schools',
  CHAT: 'chat',
  CHAT_BANS: 'chat_bans',
  CHAT_FLAGS: 'chat_flags',
  VERIFY_CODES: 'verify_codes',
  VERIFICATIONS: 'verifications',
  ADMINS: 'admins'
}

const COLLECTION_LIST = [
  COLLECTIONS.USERS,
  COLLECTIONS.ACTIVITIES,
  COLLECTIONS.ACTIVITY_PARTICIPANTS,
  COLLECTIONS.MESSAGES,
  COLLECTIONS.SCHOOLS,
  COLLECTIONS.CHAT,
  COLLECTIONS.CHAT_BANS,
  COLLECTIONS.CHAT_FLAGS,
  COLLECTIONS.VERIFY_CODES,
  COLLECTIONS.VERIFICATIONS,
  COLLECTIONS.ADMINS
]

// 旧集合名（迁移脚本用；新代码不再引用）
const LEGACY_COLLECTIONS = ['verifies']

// 旧结构里被拆出去/去掉的字段（迁移脚本与 "check-schema" 用）
const LEGACY_FIELDS = {
  users: ['verifications'],
  activities: ['owner', 'participants'],
  chat: ['members', 'nick', 'avatar'],
  chat_flags: ['nick'],
  verifies: ['__collection__']
}

// 主键约定（_id 形态）
const PRIMARY_KEYS = {
  users: 'openid',
  activities: '自动生成（云开发 add 返回的 _id）',
  activity_participants: 'activityId + "_" + openid（确定性主键，防重复报名）',
  messages: '自动生成',
  schools: '学校全称（= school）',
  chat: '自动生成',
  chat_bans: '被禁言者 openid',
  chat_flags: '自动生成',
  verify_codes: '自动生成',
  verifications: 'openid + "_" + school（确定性主键，同校 upsert）',
  admins: 'openid'
}

// 字段清单（文档 / 自检 / 迁移脚本引用；数组顺序不代表 JSON 键序）
const FIELDS = {
  users: [
    '_id', 'openid', 'nick', 'avatar', 'gender', 'bio',
    // 认证摘要（派生字段，由 verifications 集合维护；页面/接口继续读它们）
    'school', 'major', 'studentNo', 'name', 'verifyStatus', 'verifyWay', 'verifyWayText',
    'verifyPhoto', 'rejectReason', 'submittedAt', 'verifiedAt',
    'eduMail', 'mailBlocked', 'subMap', 'createdAt', 'lastLoginAt', 'updatedAt',
    'reviewedAt', 'reviewedBy', 'verifyCode'
  ],
  activities: [
    '_id', '_openid', 'type', 'title', 'desc', 'location', 'lng', 'lat', 'geoFrom', 'geoAt',
    'startTime', 'needNum', 'cost', 'tags', 'school', 'visibility',
    'ownerOpenid', 'count', 'status', 'cancelledReason', 'cancelledBy', 'matchedAt',
    'createdAt', 'updatedAt'
  ],
  activity_participants: ['_id', 'activityId', 'openid', 'joinedAt'],
  messages: ['_id', 'to', 'title', 'content', 'actId', 'read', 'createdAt'],
  schools: ['_id', 'school', 'users', 'acts'],
  chat: ['_id', 'roomId', 'from', 'text', 'createdAt'],
  chat_bans: ['_id', 'openid', 'until', 'reason', 'by', 'updatedAt'],
  chat_flags: ['_id', 'roomId', 'from', 'text', 'label', 'suggest', 'createdAt'],
  verify_codes: ['_id', 'openid', 'email', 'code', 'used', 'createdAt', 'usedAt', 'mismatch'],
  verifications: [
    '_id', 'openid', 'school', 'studentNo', 'name', 'major', 'way', 'wayText', 'photo',
    'status', 'at', 'verifiedAt', 'rejectReason', 'reviewedAt', 'reviewedBy', 'createdAt'
  ],
  admins: ['_id', 'openid', 'nick', 'activatedAt']
}

// 枚举 / 取值范围（业务不变量，代码与文档共用）
const ENUMS = {
  actType: ['script', 'escape', 'esports', 'sport', 'meal', 'travel', 'study', 'other'],
  actStatus: ['recruiting', 'matched', 'done', 'cancelled'],
  visibility: ['public', 'school'],
  costMode: ['free', 'aa', 'fixed'],
  verifyStatus: ['none', 'pending', 'verified', 'rejected'],
  verificationStatus: ['pending', 'verified', 'rejected'],
  verifyWay: ['edu', 'chsi', 'student-card', 'admission', 'campus-card', 'diploma'],
  idPrefix: { participant: 'activityId + "_" + openid', verification: 'openid + "_" + school' }
}

// 默认值（读组装时用户/档案缺失的兜底；与旧实现一致）
const DEFAULTS = {
  participantNick: '同学',
  participantAvatar: '',
  chatNick: '同学',
  chatAvatar: '',
  ownerNick: '',
  ownerAvatar: '',
  ownerSchool: ''
}

// 索引建议：名称仅作控制台命名参考；云开发索引需在控制台手工创建，
// 仓库里没有代码建索引的能力。详见 docs/report/DATABASE.md §索引建议。
const INDEXES = [
  // ---- 新增的两个集合 ----
  { collection: 'activity_participants', name: 'activityId_joinedAt', keys: [{ field: 'activityId', order: 'asc' }, { field: 'joinedAt', order: 'asc' }], unique: false, why: '按组局读参与者并按报名时间排序（hydrateActivities / chatRoom）' },
  { collection: 'activity_participants', name: 'openid_joinedAt', keys: [{ field: 'openid', order: 'asc' }, { field: 'joinedAt', order: 'asc' }], unique: false, why: 'mine(kind=join)：按 openid 查我参与过的组局' },
  { collection: 'verifications', name: 'openid_school_UNIQUE', keys: [{ field: 'openid', order: 'asc' }, { field: 'school', order: 'asc' }], unique: true, why: '同校 upsert 唯一键；与确定性 _id 双保险' },
  { collection: 'verifications', name: 'status_at', keys: [{ field: 'status', order: 'asc' }, { field: 'at', order: 'desc' }], unique: false, why: 'adminVerifications(status=pending) 审核队列：按提交时间倒序' },
  { collection: 'verifications', name: 'openid_createdAt', keys: [{ field: 'openid', order: 'asc' }, { field: 'createdAt', order: 'asc' }], unique: false, why: 'login/getProfile 组装 verifications[]（按 createdAt 还原原数组顺序）' },
  // ---- activities ----
  { collection: 'activities', name: 'status_startTime', keys: [{ field: 'status', order: 'asc' }, { field: 'startTime', order: 'asc' }], unique: false, why: 'list/nearbyActs：status in + startTime gt，按 startTime 升序' },
  { collection: 'activities', name: 'school_status', keys: [{ field: 'school', order: 'asc' }, { field: 'status', order: 'asc' }], unique: false, why: 'list(scope=school)/nearbyActs 按学校过滤' },
  { collection: 'activities', name: '_openid_createdAt', keys: [{ field: '_openid', order: 'asc' }, { field: 'createdAt', order: 'desc' }], unique: false, why: 'mine(kind=publish) 我发布的，按创建时间倒序' },
  { collection: 'activities', name: 'ownerOpenid_createdAt', keys: [{ field: 'ownerOpenid', order: 'asc' }, { field: 'createdAt', order: 'desc' }], unique: false, why: '按发起人查组局（ownerOpenid 取代旧 owner.openid 快照；_openid 继续保留兼容）' },
  { collection: 'activities', name: 'createdAt', keys: [{ field: 'createdAt', order: 'desc' }], unique: false, why: 'adminActs / adminOverview 当日新增' },
  // ---- messages ----
  { collection: 'messages', name: 'to_read_createdAt', keys: [{ field: 'to', order: 'asc' }, { field: 'read', order: 'asc' }, { field: 'createdAt', order: 'desc' }], unique: false, why: 'myMessages / unreadCount / readMessages' },
  // ---- users ----
  { collection: 'users', name: 'verifyStatus_submittedAt', keys: [{ field: 'verifyStatus', order: 'asc' }, { field: 'submittedAt', order: 'desc' }], unique: false, why: 'adminVerifications（all/verified/rejected 的派生摘要视图）、adminOverview.pending 回退' },
  { collection: 'users', name: 'school_studentNo', keys: [{ field: 'school', order: 'asc' }, { field: 'studentNo', order: 'asc' }], unique: false, why: 'verify 查重：同一学校 + 学号只能被一个账号认证' },
  { collection: 'users', name: 'createdAt', keys: [{ field: 'createdAt', order: 'desc' }], unique: false, why: 'adminOverview 当日新增用户' },
  // ---- chat / 治理 ----
  { collection: 'chat', name: 'roomId_createdAt', keys: [{ field: 'roomId', order: 'asc' }, { field: 'createdAt', order: 'asc' }], unique: false, why: 'chatRoom / chatPull：按房间 + 时间游标拉取' },
  { collection: 'chat_flags', name: 'createdAt', keys: [{ field: 'createdAt', order: 'desc' }], unique: false, why: 'adminFlags 按时间倒序分页' },
  { collection: 'chat_bans', name: 'updatedAt', keys: [{ field: 'updatedAt', order: 'desc' }], unique: false, why: 'adminBans 按操作时间倒序列出' },
  { collection: 'verify_codes', name: 'openid_email_createdAt', keys: [{ field: 'openid', order: 'asc' }, { field: 'email', order: 'asc' }, { field: 'createdAt', order: 'desc' }], unique: false, why: 'sendEduCode 重发间隔 / verify 按 openid+email+code 查码' },
  { collection: 'verify_codes', name: 'openid_createdAt', keys: [{ field: 'openid', order: 'asc' }, { field: 'createdAt', order: 'desc' }], unique: false, why: 'sendEduCode 取该用户最近一条验证码' },
  { collection: 'schools', name: 'users', keys: [{ field: 'users', order: 'desc' }], unique: false, why: 'schoolCircles 按认证人数倒序取前 N' }
]

// 需要在控制台配置的唯一性 / 校验约束（云开发不强制，列出来供部署核对）
const CONSTRAINTS = [
  { collection: 'verifications', kind: 'unique', keys: ['openid', 'school'], note: '同一用户同一学校只保留一条认证记录（_id 确定性主键 + upsert）' },
  { collection: 'activity_participants', kind: 'unique', keys: ['_id'], note: '_id = activityId + "_" + openid，天然保证同一用户同一组局只报名一次' },
  { collection: 'users', kind: 'unique', keys: ['_id'], note: '_id = openid；同校同学号已认证由 verify 查重' },
  { collection: 'activities', kind: 'invariant', keys: ['count'], note: 'count === activity_participants 中该 activityId 的条数；仅 join/leave 在事务内维护，缺省（发布时未写）视为 0' },
  { collection: 'activities', kind: 'invariant', keys: ['ownerOpenid', '_openid'], note: 'ownerOpenid === _openid === 发起者 openid；owner 快照已删除，读取时从 users 组装' },
  { collection: 'users', kind: 'derived', keys: ['verifyStatus', 'school', 'studentNo', 'name', 'major', 'verifyWay', 'verifyWayText', 'verifyPhoto', 'rejectReason', 'submittedAt', 'verifiedAt'], note: '派生摘要由 verifications 集合按 createdAt 顺序 + 最近提交（at 最大）一条维护' }
]

module.exports = {
  COLLECTIONS,
  COLLECTION_LIST,
  LEGACY_COLLECTIONS,
  LEGACY_FIELDS,
  PRIMARY_KEYS,
  FIELDS,
  ENUMS,
  DEFAULTS,
  INDEXES,
  CONSTRAINTS
}
