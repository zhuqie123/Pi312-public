# 研pi服务端 · Node.js 24

这个服务在一个域名下提供主屏幕应用、下载中心、AI 对话和用量查询。它只监听 127.0.0.1，外部访问使用 HTTPS。部署不需要安装 npm 依赖。学习资料和对话记录仍保留在学生设备上，接入码不提供跨设备数据同步。

## 服务配置

1. 将服务端包放入 /opt/yanpi，创建无登录权限的系统用户 yanpi。把 settings.example 复制到 /etc/yanpi/credentials，文件归 root 所有、仅允许 root 和 yanpi 组读取。填入实际域名、模型 ID、所选供应商的密钥、价格和每日预算。计价单位是元／百万 Token。需要支持其他站点时，把受信任的网页来源加到 YANPI_ORIGINS。
2. 确认 /usr/bin/node 是 Node.js 24。用包中的 yanpi.service 配置 systemd，运行 systemctl enable --now yanpi.service。把 Caddyfile.example 里的域名换成已指向本机的域名，在 Caddy 中启用这一站点。仅对外开放 HTTPS 及签发证书所需的 HTTP。使用其他反向代理时关闭流式响应缓冲。
3. 访问 /healthz 检查进程可用性。用一个测试用户完成一次真实问答，对照供应商账单，再开始发码。服务日志不要记录请求正文或授权头。密钥更换后重启服务。

## 发码和用量

在 /opt/yanpi 下以 yanpi 用户运行。用户编号用内部随机代号，不填手机号或真实姓名。

```sh
node --env-file=/etc/yanpi/credentials cli.mjs issue student01 80000
node --env-file=/etc/yanpi/credentials cli.mjs report
node --env-file=/etc/yanpi/credentials cli.mjs limit student01 50000
node --env-file=/etc/yanpi/credentials cli.mjs rotate student01
node --env-file=/etc/yanpi/credentials cli.mjs revoke student01
```

issue 和 rotate 仅显示一次完整接入码。请私下转交，学生从设置中粘贴。接入码等同于个人访问凭证。轮换后旧码失效，原额度记录保留。命令只在服务器本地运行，不开放远程管理接口。

每人每分钟最多 12 个请求、同时 2 个，全站同时 48 个。一次学习操作可能包含多轮模型请求。每日额度按北京时间零点重置。服务端只保存用户代号、接入码摘要、请求编号、时间、模型、用量和人民币估算。发往供应商的学习片段仍受其数据政策约束。

账本中的 pending 是预留，measured 按接口返回量结算，failed 是明确拒绝且未计费的请求，estimated 是未收到完整用量的保守估算。预算是按预留和配置价格计算的保护措施，实际费用可能受缓存、计价分档和上游计量方式影响，请同时设置供应商限额。单机 SQLite 账本应定期备份。
