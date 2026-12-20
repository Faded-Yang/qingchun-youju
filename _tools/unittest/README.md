# `_tools/unittest` —— 核心纯函数单元测试

第 11 题「单元测试」的新增测试代码。**不依赖云环境、不依赖 npm 包**，Node 直接跑。

```powershell
# 在项目根 C:\Users\95959\WeChatProjects 下
node _tools\unittest\run-tests.js
node _tools\unittest\run-tests.js validate   # 只跑文件名含 validate 的
```

最近一次实跑（2026-12-20，Node v24.21.0）：
**通过 98 / 98 条用例，失败 0；断言 265 条**，退出码 0。

## 文件

| 文件 | 行数 | 内容 |
| --- | ---: | --- |
| `run-tests.js` | 47 | 入口：加载 4 个 `*.test.js`，汇总，失败 exit 1 |
| `harness.js` | 122 | 零依赖断言器（`suite / test / eq / ok / throws / rejects / run`），支持 async |
| `format.test.js` | 202 | `gateway/lib/format.js`：时间格式化、可见性门禁、锁定卡、脱敏 · **31 用例** |
| `validate.test.js` | 257 | `gateway/middleware/validate.js`：规则引擎 + async 中间件 + 报错顺序 · **33 用例** |
| `errors.test.js` | 120 | `gateway/errors.js`：AppError、`bad()` 默认码回归、信封、码表 · **15 用例** |
| `studentno-boundary.test.js` | 122 | `gateway/lib/studentno.js`：4/20 位、6–14 位邮箱账号、6 位 sameNo 阈值等边界 · **19 用例** |

另有原有的 `miniprogram-1/_tools/check-studentno.js`（43 条断言）与 `_tools/gwtest/` 差分测试、
`_tools/check-all.ps1` 静态门禁，见 `docs/report/第7-13题/第11题-单元测试.md`。

## 约定

- 只测**真实生产模块**（`require` 进来），测试里不复制被测算法的实现。
- 一个 `test(...)` 钉一个行为；输入用等价类 + 边界值；断言失败会打印期望/实际。
- 时间断言用 `new Date(y, m - 1, d, h, mi)` 本地构造，避免时区依赖。
- 不写文件、不发网络请求、不加载 `wx-server-sdk`。
- 不改任何生产代码；测试只读生产模块。

## 加一条用例

在对应 `*.test.js` 里：

```js
suite('xxx.js · 分组名', () => {
  test('一句话说清输入 → 预期', () => {
    eq(actual, expected)
  })
})
```

`throws(fn, { code, message, name })` / `await rejects(fn, {...})` 用来断言异常；
`ok(cond, label)` 断言真值；`eq` 是 `assert.deepStrictEqual`。
