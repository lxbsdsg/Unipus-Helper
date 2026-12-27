<div align="center">
  <img src="unipus_web/web/mark.svg" width="76" height="76" alt="Unipus Helper">
  <h1>Unipus Helper</h1>
  <p><strong>把 U 校园的课程练习与学习时长，收进一个安静的本地工作台。</strong></p>
  <p>
    <a href="https://github.com/lxbsdsg/Unipus-Helper/releases/latest"><img src="https://img.shields.io/badge/version-2.1.0-165FEA?style=flat-square" alt="Version 2.1.0"></a>
    <img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.12+">
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-2D8C58?style=flat-square" alt="MIT License"></a>
  </p>
  <p>
    <a href="https://github.com/lxbsdsg/Unipus-Helper/releases/latest/download/UnipusHelper.exe"><strong>下载 Windows 版</strong></a>
    &nbsp;·&nbsp;
    <a href="#quick-start"><strong>从源码启动</strong></a>
    &nbsp;·&nbsp;
    <a href="#features"><strong>主要功能</strong></a>
  </p>
</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/workspace-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/workspace-light.png">
    <img src="docs/assets/readme/workspace-light.png" width="920" alt="Unipus Helper 工作台">
  </picture>
</p>

> 本项目仅面向个人学习。请勿用于考试、测评或任何要求独立完成的场合。

<a name="features"></a>
## 主要功能

| 能力 | 说明 |
| --- | --- |
| **刷正确率** | 完成老师布置的必修内容，或加载完整目录后自选未完成题目。支持固定正确率比例与随机区间，目录模式可整选单元、小节并跳过已完成题目。 |
| **刷时长** | 选择课程与多个学习内容并行计时，每项可设置固定秒数或随机区间。暂停会停止计时，恢复后重新开始。 |
| **实时工作台** | 多账号任务独立运行，支持开始、暂停、恢复、停止与移除。课程选择、进度和状态在浏览器中即时更新，界面支持深浅色主题。 |
| **诊断与隐私** | 内置运行日志、网络请求面板和脱敏问题报告。密码不进入浏览器存储，可选保存的凭据会加密存放在本机。 |

<a name="quick-start"></a>
## 快速开始

### 下载即用

前往 [Releases](https://github.com/lxbsdsg/Unipus-Helper/releases/latest) 下载 `UnipusHelper.exe`，双击运行即可。程序会自动打开浏览器，并保留控制台窗口显示日志；关闭该窗口会停止本地服务。仅支持 Windows。

### 从源码启动

需要 Python 3.12 或更高版本。以下命令均在项目根目录执行。

| 用途 | Windows | macOS / Linux |
| --- | --- | --- |
| 启动 Web UI | 双击 `run.bat` | `./run.sh` |
| 终端备选模式 | 双击 `run-cli.bat` | `./run.sh --cli` |
| 仅启动服务，不打开浏览器 | `run.bat --no-browser` | `./run.sh --no-browser` |

启动脚本会自动创建 `.venv` 并安装依赖，默认源不可用时自动改用清华镜像。服务默认监听 `127.0.0.1:8765`，端口被占用时会自动寻找可用端口。

命令行启动时可追加 `--no-browser` 等参数；按 `Ctrl+C` 停止服务。

首次在 macOS / Linux 运行时，如提示没有执行权限，先执行 `chmod +x run.sh`。

<details>
<summary><strong>手动安装依赖</strong></summary>

```bash
python -m venv .venv

# Windows
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m unipus_web

# macOS / Linux
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m unipus_web
```

</details>

## 使用流程

1. 点击「添加任务」，输入 U 校园账号，或选择「已保存账号」。勾选保存后，凭据与登录态会加密存放在本机。
2. 选择「刷正确率」或「刷时长」。
3. 按界面选择课程、教程、题目范围或计时内容。正确率可填 `1` 或 `0.7,1`，每项时长可填 `30` 或 `10,30`。
4. 在「任务总览」查看进度，按需暂停、恢复或停止。遇到问题时打开「运行日志」「网络请求」，或导出问题报告。

<details>
<summary><strong>终端备选模式与常用参数</strong></summary>

终端模式适合无浏览器环境或脚本调用。凭据可通过参数或环境变量提供，不会写入日志。

```bat
set UNIPUS_USERNAME=你的账号
set UNIPUS_PASSWORD=你的密码
run-cli.bat
```

```bat
run-cli.bat --yes
run-cli.bat --catalog --score 0.7,1
run-cli.bat --no-prompt --yes
```

| 参数 | 说明 |
| --- | --- |
| `--port 8765` | 指定端口；不可用时自动改用其他空闲端口 |
| `--no-browser` | 启动服务但不自动打开浏览器 |
| `--proxy http://127.0.0.1:7890` | 为 U 校园请求设置代理 |
| `--host 127.0.0.1` | 指定监听地址，默认仅允许本机访问 |
| `--no-multi-question` | 关闭实验性的多小题提交 |
| `--cli` | 不启动 Web UI，直接在终端运行 |
| `--yes` | CLI 模式自动选择第一个课程或教程 |
| `--catalog` | CLI 模式加载完整目录并选择未完成题目 |
| `--score 1` / `--score 0.7,1` | 设置固定或随机正确率比例 |
| `--no-prompt` | 不等待交互输入；缺少凭据或需要选择时直接退出 |

</details>

## 本地与安全

- **只监听本机** 服务默认绑定 `127.0.0.1`，并校验 `Host` 头，拒绝非本机来源访问。
- **凭据可选保存** 默认不落盘。选择保存时，Windows 使用 DPAPI 加密，其他系统使用 AES-GCM 与本地随机密钥；密码不会进入日志、网络面板、问题报告或浏览器 `localStorage`。
- **报告自动脱敏** 导出的 zip 会剔除登录、用户信息与学习进度请求，并脱敏账号、姓名、手机号、Cookie、Authorization 和密码字段。
- **任务保护** 刷题提交限制为每个任务每分钟 5 次。客观题得到 0 分时任务会自动暂停，避免连续提交异常。

## 已知限制

| 项目 | 当前行为 |
| --- | --- |
| 多小题提交 | 属于实验性功能，默认开启，可用 `--no-multi-question` 关闭。 |
| 指定得分 | 通过答对与答错比例实现，不直接修改评分字段。单选、选词填空、排序等客观题较可靠；写作、翻译等主观题可能不受控，遇到问题时请改回 `1`。 |
| 不支持的题型 | `review & check`、评论与讨论、文件上传、多选题会被跳过，并在日志中记录原因。 |
| 登录验证码 | 不处理验证码。已保存账号优先复用加密登录态；服务端要求验证码时，需要等待风控解除后在官方页面或本工具重新登录。 |
| 时长统计 | 本地进度表示本次任务累计时长，U 校园后台统计可能有延迟。暂停会发送停止请求，恢复后重新开始计时。 |
| 视频弹题 | 会提交官方观看进度标记并回查结果；若服务端仍未记录完成，任务会标记为跳过，需要完整播放视频后重试。 |
| 全目录模式 | 只选择时间窗内且状态为未完成的题目。状态获取失败的单元会标记为未知，不会提交其中题目。 |
| 联网验证 | 仓库不包含联网集成测试，只提供登录与拉取课程列表的只读冒烟脚本。 |

## 常见问题

<details>
<summary><strong>双击 <code>run.bat</code> 没有反应？</strong></summary>

确认已安装 Python 3.12 或更高版本并加入 `PATH`。可以在终端执行 `python --version` 检查。

</details>

<details>
<summary><strong>提示端口不可用？</strong></summary>

程序会依次尝试 `8765–8799`，整段端口被占用或被 Windows 保留时会自动改用系统分配的空闲端口。也可以使用 `--port` 指定其他端口。

</details>

<details>
<summary><strong>任务已完成，但必修内容没有全部完成？</strong></summary>

不支持的题型会被跳过。打开日志面板搜索 `skipped` 查看具体原因，或到 U 校园网页手动完成。

</details>

<details>
<summary><strong>提示「本次得分为 0，已自动暂停」？</strong></summary>

当前题型可能不适用该提交路径，或服务端判分逻辑已经变化。请在 U 校园页面核对该题，确认后手动恢复；若反复出现，请导出问题报告反馈。

</details>

<details>
<summary><strong>保存的账号在哪里？</strong></summary>

默认保存在用户目录的 `.unipus_helper/credentials.dat`，Windows 下由 DPAPI 加密。可通过环境变量 `UNIPUS_DATA_DIR` 修改数据目录。

</details>

<a name="development"></a>
## 开发

技术栈为 Python 3.12+、FastAPI、Uvicorn、httpx、BeautifulSoup、cryptography、websockets，以及无需构建步骤的原生 HTML / CSS / JavaScript。

```bash
# 离线测试
.venv\Scripts\python.exe -m pytest

# 安装 Playwright 后运行浏览器测试
.venv\Scripts\python.exe -m pytest -m e2e
```

只读登录冒烟脚本只执行「登录 + 拉取课程列表」，不会提交答案。

```bat
set UNIPUS_USERNAME=你的账号
set UNIPUS_PASSWORD=你的密码
.venv\Scripts\python.exe scripts\smoke_login.py
```

<details>
<summary><strong>目录结构</strong></summary>

```text
unipus_web/
├── app.py                # FastAPI 组装、静态资源、Host 校验与异常处理
├── routes/               # 任务、账号、诊断与 WebSocket 事件接口
├── api/                  # U 校园 HTTP 客户端与异常类型
├── core/                 # 课程树、答案、提交、刷题、计时、状态机与报告
├── web/
│   ├── index.html
│   ├── style.css         # 主题令牌与基础样式
│   ├── css/              # 导航、控件、工作台、目录、诊断与响应式布局
│   ├── js/               # 任务、目录、账号、设置与实时事件模块
│   └── *.svg             # 本地图标与插画
├── __main__.py           # Web 启动与端口探测
├── cli.py                # 终端备选模式
├── credentials.py        # DPAPI / AES-GCM 凭据存储
├── network_log.py        # 网络请求录制与脱敏
└── events.py             # 工作线程到 asyncio 的事件总线
```

</details>

更多状态机、接口契约与边界约定见 [设计说明](docs/superpowers/specs/2026-10-21-unipus-web-design.md)。

## 免责声明

本项目仅供学习与研究使用，完全开源。使用本程序产生的一切后果由使用者自行承担，与作者无关。请勿用于任何牟利或商业用途，请勿在考试、测评等要求独立完成的场合使用。请遵守所在学校的规定与 U 校园的服务条款。
