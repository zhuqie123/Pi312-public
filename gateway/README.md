# 研pi服务端 · Node.js 24

这个服务在一个域名下提供主屏幕应用、下载中心、AI 对话和用量查询。它只监听 127.0.0.1，外部访问使用 HTTPS。部署不需要安装 npm 依赖。学习资料和对话记录仍保留在学生设备上，接入码不提供跨设备数据同步。

## 服务配置

1. 将服务端包放入 /opt/yanpi，创建无登录权限的系统用户 yanpi。把 settings.example 复制到 /etc/yanpi/credentials，文件归 root 所有、仅允许 root 和 yanpi 组读取。填入实际域名、模型 ID、所选供应商的密钥、价格和每日预算。计价单位是元／百万 Token。需要支持其他站点时，把受信任的网页来源加到 YANPI_ORIGINS。
2. 确认 /usr/bin/node 是 Node.js 24。用包中的 yanpi.service 配置 systemd，运行 systemctl enable --now yanpi.service。把 Caddyfile.example 里的域名换成已指向本机的域名，在 Caddy 中启用这一站点。仅对外开放 HTTPS 及签发证书所需的 HTTP。使用其他反向代理时关闭流式响应缓冲。
3. 访问 /healthz 检查进程可用性。用一个测试用户完成一次真实问答，对照供应商账单，再开始发码。服务日志不要记录请求正文或授权头。密钥更换后重启服务。

## 学生账号与运营后台

从托管版书架点「账号」，粘贴完整接入码可同时连接本站 AI，查看套餐、每日余额、七天用量和反馈回复。已连接本站的学生无需再登录。单独访问本域名的 `/account/` 也能查询。接入码保留在当前页面内存中。仅使用静态文件的离线版没有此入口。

在服务器的 `/opt/yanpi` 下以 yanpi 用户运行下列命令。后台与网关使用同一份配置和 SQLite 账本。

```sh
node --env-file=/etc/yanpi/credentials cli.mjs admin
```

管理页仅监听 `127.0.0.1:8788`。远程操作时，在自己的电脑执行 `ssh -N -L 8788:127.0.0.1:8788 用户名@服务器`，打开 `http://127.0.0.1:8788/`，粘贴服务器终端显示的本次口令。登录会话有效一小时。管理完按 Ctrl+C 停止后台，口令随进程失效。请勿向公网代理管理端口或记录管理口令。

默认基础版、进阶版和强化版每日分别为 3 万、10 万和 30 万 Token。修改套餐会立即影响该套餐的所有学生，保留当天已用量。到期日按北京时间计算，次日恢复个人额度。新建账号的个人额度取创建时的基础版额度，旧账号保留原值。命令行 `limit` 会改为个人额度。套餐分配不收款。

后台可回复反馈、发布和撤回学生公告，并查询 GitHub 的公开稳定版。安装包仍按原有签名和发布流程复核。后台展示最近 30 次网页管理操作，账号页展示最近 30 条个人反馈。账本保留反馈正文、回复、套餐、公告和操作记录，需按运营方的数据保留规则管理备份与访问权限。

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

每人每分钟最多 12 个请求、同时 2 个，全站同时 48 个。一次学习操作可能包含多轮模型请求。每日额度按北京时间零点重置。计量记录包含用户代号、请求编号、时间、模型、用量和人民币估算。接入码只保存摘要。发往供应商的学习片段仍受其数据政策约束。

账本中的 pending 是预留，measured 按接口返回量结算，failed 是明确拒绝且未计费的请求，estimated 是未收到完整用量的保守估算。预算是按预留和配置价格计算的保护措施，实际费用可能受缓存、计价分档和上游计量方式影响，请同时设置供应商限额。单机 SQLite 账本应定期备份。
