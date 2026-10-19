// 统一网关：所有前端请求经此云函数分发。
// 这里刻意只留一行转发 —— 路由、鉴权、校验、限流、日志都在 router/middleware 里，
// 入口不承载任何业务判断，看这一个文件就够了。
const router = require('./router')

exports.main = async (event) => router.dispatch(event || {})
