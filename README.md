# dsh-plugin-market

自建的 DeepSeek Harness 插件市场，用 Git 维护：`market.config.json` 是唯一手改的清单，`index.json` 由脚本从 Git 历史生成，插件源码就放在同一个仓库里。

## 目录结构

```
index.json            # 生成物：市场索引，DSH 读取这个文件
market.config.json    # 清单：市场标题、分类/标签、以及要收录哪些插件
icons/                # 从各插件复制来的图标，供索引以同源相对路径引用
dist/                 # `pnpm pack` 打出的离线安装包（GitHub 连不上时用）
plugins/<名称>/       # 一个插件 = 一个 bundle 包
docs/                 # 图文安装教程与截图
scripts/
  build-index.mjs     # 由清单 + Git 历史生成 index.json
  validate-index.mjs  # 离线校验 index.json（等价 DSH 的格式 1 校验）
  serve.mjs           # 本地静态服务，提供给 DSH 拉取
  annotate-install-dialog.py / draw-install-routes.py  # 生成 docs/ 里的插图
```

## 快速开始

```powershell
.\market.cmd build      # 生成 index.json
.\market.cmd validate   # 离线校验（无问题时打印 ok）
.\market.cmd dist       # 打包 dist/*.tgz（GitHub 连不上的机器用它离线安装）
.\market.cmd serve      # 本地索引：http://127.0.0.1:8765/index.json
```

`market.cmd` 会自动找 Node.js（PATH → Program Files → DSH 自带运行时），所以本机没装 Node 也能用。等价的手动形式是 `node scripts/build-index.mjs` 等。

`git` 需要可用；本机用 winget 安装的 Git 已在机器 PATH 中（`D:\Program Files\Git\cmd`）。

## 在 DSH 中启用

索引地址必须能被 Harness 主进程直接 fetch（不接受重定向、默认 15 秒超时）。已发布到 GitHub 后，索引地址是：

```
https://raw.githubusercontent.com/yujc94/dsh-plugin-market/main/index.json
```

两种配置方式：

1. **界面**：插件页的 Discover（市场）标签里添加上面的地址。
2. **profile 补丁**：覆盖已有的 `plugin-market` 行，`config` 是整体替换而不是深合并：

```yaml
- id: plugin-market
  config:
    indexes:
      - https://raw.githubusercontent.com/yujc94/dsh-plugin-market/main/index.json
```

GitHub 不可达时，可以在本机跑 `market.cmd serve`，把 `http://127.0.0.1:8765/index.json` 加进同一个 `indexes` 列表。

## 新增一个插件

1. 在 `plugins/` 下新建目录，放入一个 bundle：
   - `package.json`（声明 `dsh.bundle.patch`；有界面则再加 `dsh.client`）
   - `cordis.patch.yml`（`insert` 一行指向自己）
   - `index.js`（Host 半；纯界面插件可只有 `export function apply() {}`）
   - `client.js`（可选，`window.__ModuleLoader__.load({ id: '<包名>', ... })`）
   - `locale/en.json`、`locale/zh.json`（`meta.title` / `meta.description`）
   - `icon.svg`（≤256 KiB）
2. 在 `market.config.json` 的 `plugins` 里加一条 `{ "dir": "plugins/<目录>" }`。
3. `node scripts/build-index.mjs && node scripts/validate-index.mjs`，然后提交。

`build-index.mjs` 会为每个插件取「最后一次改动该目录的提交」作为版本固定的 commit，并用该提交的时间作为 `publishTimestamp`（秒）。

## 发布

已发布到 **https://github.com/yujc94/dsh-plugin-market**，`market.config.json` 的 `repository.url` 与它一致。

日常发布流程：

```powershell
.\market.cmd build      # 重新生成 index.json（会固定每个插件的 commit）
.\market.cmd validate   # 提交前自检
git add -A; git commit -m "更新插件"; git push
```

换成别的托管平台时，改 `market.config.json` 的 `repository.url` 后重新 build。索引地址：

| 平台 | 索引 URL |
| --- | --- |
| GitHub | `https://raw.githubusercontent.com/<owner>/<repo>/main/index.json` |
| Gitee | `https://gitee.com/<owner>/<repo>/raw/main/index.json` |
| GitHub（直连不通时） | `https://ghproxy.net/https://raw.githubusercontent.com/<owner>/<repo>/main/index.json` |

发布之后，市场条目可以直接从 Git 提交安装，安装参数形如：

```
git+https://github.com/yujc94/dsh-plugin-market.git#<40 位 commit>&path:/plugins/<目录>
```

## 在其他电脑上使用

完整的分步图文说明见 **[docs/install-guide.md](docs/install-guide.md)**（含对话框逐项标注与报错对照）。

最短路径：插件页 → **「发现」** 标签 → 「添加索引源」→ 填
`https://raw.githubusercontent.com/yujc94/dsh-plugin-market/main/index.json` → 选中插件点安装。

这个仓库是「一个仓库放多个插件」的结构，所以在「添加插件」里手动粘贴地址时必须带子目录参数，否则会失败：

| 填法 | 结果 |
| --- | --- |
| `git+https://github.com/yujc94/dsh-plugin-market.git#main&path:/plugins/side-chat` | ✅ 正确 |
| `https://github.com/yujc94/dsh-plugin-market` | ❌ 根目录没有 `package.json` |
| `https://github.com/yujc94/dsh-plugin-market/tree/main/plugins/side-chat` | ❌ 解析器直接拒绝 |

对话框里的「安装源」（npm 源）与 GitHub 安装无关，保持默认即可。访问 GitHub 较慢时，可以先把索引文件下载到本机，用 `market.cmd serve` 或任意静态服务器提供 `http://` 地址后再添加。

## 已知限制

- Harness 的 Git 源必须是 **https** 且为规范 URL，`commit` 必须是 40 位小写 SHA。本地 `file://` 或 `http://` 地址不能作为安装源——所以本地阶段市场可以浏览、可以校验，真正的「安装」要等推送到 https 托管之后。
- 本地想立刻安装某个插件，请让 DSH 以绝对目录安装该 bundle（`plugin_manager` 的 `install_bundle`），而不是走市场条目。
- 本地索引服务需要保持运行；它不处理重定向（Harness 以 `redirect: "error"` 拉取）。

## 索引格式要点

校验器已实现这些规则，违反时 `plugin-market/invalid-index` 会带上路径：

| 字段 | 规则 |
| --- | --- |
| `format` | 必须是数字 `1`（字符串 `"1"` 不合法） |
| `title` | 必填；字符串，或语言对象 |
| 语言对象 | 键必须小写（`zh-cn` 而非 `zh-CN`），且必须含 `en` |
| `plugins[].name` | npm 包名正则，且不可重复 |
| `versions[]` | 非空；`version` 必须是严格 SemVer；同一插件内不可重复 |
| `publishTimestamp` | UNIX **秒**，整数，`< 10^11` |
| `source.git.url` | 仅 https、规范形式（`new URL().href` 等于原字符串）、至少两段路径、非压缩包 |
| `source.git.commit` | 40 位小写十六进制 |
| `source.git.path` | 仓库内包目录，`[A-Za-z0-9._@+-]` |
| `icon` | base64 data URL（≤32 KiB），或解析后为 https / 与索引同源 |
| `metadata.category` / `labels` / `sortKeys` | 必须先在顶层 `metadata` 中声明 |
| `engines.dsh` | 非空 SemVer range，不能用 `workspace:` |
