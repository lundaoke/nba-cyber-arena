# 使用 ChatGPT 订阅授权（个人本地版）

这是独立的 Sign in with ChatGPT 官方 OAuth 接入，适合用户本人电脑上的 NBA Cyber Arena；不是 Codex 登录状态复用，也不是通用 API Key。只有 OpenAI 判定符合条件、并且在授权页面实际同意 ChatGPT plan usage 的账号才可调用推理。仅登录账号不等于已授权使用订阅额度。额度由 OpenAI 管理，应用不会承诺额外额度或自动切换其他计费方式。

## 实现与安全范围

- Node.js 18+ 标准库；尝试查询官方 DevKit 的 `@siwc/local` 包时 npm 返回 404，因此本实现按照公开协议实现，不声称使用 DevKit SDK。
- 本地服务器绑定 `127.0.0.1`。OAuth 回调固定 `http://127.0.0.1:<port>/auth/callback`，不接受用户指定其他回调地址。
- 每次授权独立生成 PKCE S256、state、nonce；授权回调使用 state 校验且只消费一次。初次授权采用官方动态注册，保存返回的 issued client ID；每台设备复用其随机 host ID。使用 OpenAI 的固定 JWKS 端点验证 ID token 的 RSA 签名、发行方、受众、有效期限、nonce 及账号身份。
- 各连接独立保存账号、client ID 和 token，默认在用户的 `~/.config/nba-cyber-arena/chatgpt/` 下。Unix 目录/文件分别为 0700/0600，原子替换，锁避免多个进程刷新同一令牌；Windows 须保证目录由当前用户拥有且其 ACL 不允许其他普通用户访问。凭据文件不受操作系统密码库加密保护，不应拷贝、提交或分享。程序崩溃残留锁文件时需先确认没有其他实例，再删除 `profiles.lock`。
- 前端只获取连接状态和模型目录，不接收 access token、refresh token 或 ID token。为了避免把已保存 ID token 暴露给本地前端，重新授权时不发送可选的 `id_token_hint`，因此可能再次看到账号选择窗口。
- 从官方公共 `/v1/models` 获取可展示模型的 slug/名称；推理使用公共 `POST /v1/responses`，固定不存储、流式调用，只在收到完成事件后返回；无完成事件或额度错误均不能得出有效比赛决策。
- 刷新令牌更新为服务端返回的新令牌。退出登录时尝试官方发现文档给定的撤销端点；撤销未确认时仍清除本地令牌，但须向用户明确说明并提示在 ChatGPT 设置中断开连接。

## 验证状态

`node --test test/chatgpt-plan.test.mjs` 覆盖动态注册、PKCE、模拟 RSA 签名、授权拒绝、错误 state、重复/过期回调、错误 nonce/issuer/audience、权限缺失、模型选择、刷新轮换与串行、撤销成功/失败、Responses 流完整性和额度限制。所有测试使用临时凭据目录与本地模拟响应，不访问真实账号、不发生真实订阅用量。目前尚未用真实 ChatGPT 账号完成端到端授权和首次推理；需要用户本人在本机浏览器确认授权，实际模型目录和额度以服务端结果为准。

## 官方依据

- [开源应用接入快速示例](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt)
- [注册和登录](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- [连接、刷新和退出](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)
- [模型和推理](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
- [错误及恢复](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery)

取消比赛时，调用方可向 `streamResponse({...,signal})` 传入 AbortSignal，取消将终止正在进行的推理请求且不会返回成功结果。已开始的 OAuth 令牌刷新仍须完成原子保存（防止服务端轮换后丢失新令牌）；取消后不再发起推理。官方 [令牌说明](https://developers.openai.com/siwc/token-sharing-open-source/token-reference) 明确刷新成功会返回替换 refresh token：在授予 offline_access 时缺少替换令牌按协议错误拒绝，不继续使用不明确的令牌状态。

## 本地首次使用

1. 拉取本版本，执行 `npm start`，浏览器打开 `http://127.0.0.1:3000`。
2. 在「赛事设置」的 ChatGPT 订阅授权中点击 **Continue with ChatGPT**，进入官方登录/授权页面。确认允许使用 ChatGPT plan usage 后返回游戏（不要把授权码或令牌复制给任何人）。
3. 确认显示「使用 ChatGPT 订阅」和实际可用模型列表。每支球队独立选择模型（也可混用 NPC/真人），再开始选秀。没有有效订阅权限时模型选项不会出现。
4. 先用一场 5 人对阵进行小规模实测；选人、战术、采访各调用一次或多次，可能消耗订阅配额。模型可见不等于推理资格已验证，以真实成功响应为准；用量请到「管理 ChatGPT 用量」查看。
5. 可以退出本地授权或切换账户。正在使用订阅的赛事需先结束/取消，避免在不同账户间意外切换计费；失败的请求不自动切换到 API Key 或其他模型。

在受限测试环境下，可通过本地启动环境变量 `NBA_CHATGPT_STORAGE_DIR` 指定独立的私有测试目录（不要把它设在 Git 仓库内）。正常个人使用无需设置。
