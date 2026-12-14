# 在另一台电脑上安装这套插件

适用于 **DSH Desktop 0.3.0-rc.1**（更早的版本界面措辞可能略有差异）。

![两条安装路线](install-routes.png)

## 先记住两点，能少走弯路

1. **这是「一个仓库里放多个插件」的结构**（`plugins/` 下每个子目录一个插件），所以不能用 GitHub 的普通链接直接装。DSH 的单插件对话框只认「仓库根目录就是插件」的地址，本仓库根目录没有 `package.json`。
2. **对话框里的「安装源」是 npm 源**，只影响 npm 包（以及插件自己的 npm 依赖）去哪下载。装 GitHub 上的插件**不经过**它，保持默认即可。

---

## 方式 A：用「发现」标签 + 索引源（推荐）

索引里已经把每个插件的 commit 固定好了，点一下就能装，后续更新也会亮出来。

1. 打开左侧 **插件** 页。
2. 切到 **「发现」** 标签（第一次是空态：「还没有插件索引」）。
3. 点 **「添加索引源」**（已经有索引时：点工具栏的索引下拉 → **「管理索引源…」**）。
4. 在「索引源」对话框里，把下面这条填进 **「源地址」**，然后点 **「添加」**：

   ```
   https://raw.githubusercontent.com/yujc94/dsh-plugin-market/main/index.json
   ```

5. 回到「发现」，就能看到三个插件，点 **安装**。

> 「源地址」也可以填 Git 仓库地址 `https://github.com/yujc94/dsh-plugin-market`（注意：**不要**带 `/tree/main/...` 子路径，也不要带末尾斜杠）。填 Git 地址时对话框会多出两个字段：**索引文件路径** 填 `index.json`，**Git 引用** 填 `main`。

---

## 方式 B：用「添加插件」粘贴地址（你截图里的两个框）

![添加插件对话框：两个框分别填什么](add-plugin-dialog-annotated.png)

### ① 第一个框（包名 / GitHub 地址 / 本地路径）

**一次粘贴一个插件地址**，然后安装。仓库是多插件结构，所以地址末尾必须带 `&path:/plugins/<子目录>`。

**推荐写法**（跟着 `main` 的最新提交走）：

| 插件 | 名称 | 粘贴这个 |
| --- | --- | --- |
| 输入框时钟 | `dsh-plugin-clock` | `git+https://github.com/yujc94/dsh-plugin-market.git#main&path:/plugins/dsh-plugin-clock` |
| 会话清理 | `@local/dsh-session-cleanup` | `git+https://github.com/yujc94/dsh-plugin-market.git#main&path:/plugins/session-cleanup` |
| 侧边聊天 | `@local/dsh-side-chat` | `git+https://github.com/yujc94/dsh-plugin-market.git#main&path:/plugins/side-chat` |

**固定版本写法**（和索引里完全一致，不会随仓库更新而变）：

```
git+https://github.com/yujc94/dsh-plugin-market.git#cbc85f20be24c1515d4a60b9e6dd28ca70c54068&path:/plugins/dsh-plugin-clock
git+https://github.com/yujc94/dsh-plugin-market.git#83486dd135cbc9fe0dfd97520b4882f4dc2a601e&path:/plugins/session-cleanup
git+https://github.com/yujc94/dsh-plugin-market.git#83486dd135cbc9fe0dfd97520b4882f4dc2a601e&path:/plugins/side-chat
```

### ② 第二个框（安装源）

**保持默认「npm 官方源」就行**。它只在第一个框填 npm 包名（例如 `some-plugin`、`@scope/pkg`）时才起作用；GitHub 地址和 `.tgz` 直链都不走它，所以也不用改成「自定义地址」。

> 这条在界面上也有说明：安装失败时如果卡在 GitHub，会提示「GitHub 地址和 .tgz 直链不经过安装源，需要本机能直接访问它或配置代理」。

### 不要这样填（都是实测会被拒或失败的形式）

| 填法 | 结果 |
| --- | --- |
| `https://github.com/yujc94/dsh-plugin-market` | 仓库根目录没有 `package.json`，报「安装命令失败，原因见安装详情」 |
| `https://github.com/yujc94/dsh-plugin-market/tree/main/plugins/side-chat` | 直接拒绝：「无法识别这个包名或地址：a URL must point at a git repository or a tarball」 |
| `https://github.com/yujc94/dsh-plugin-market/`（末尾斜杠） | 同上，被拒 |
| `yujc94/dsh-plugin-market` | 被当成 npm 包名 →「无法识别这个包名或地址」 |
| `@local/dsh-side-chat`（只填包名） | 走 npm 源查询，`@local/*` 没有发布到 npm →「未找到相关插件」 |

---

## 装不上 / 连不上 GitHub 时：用离线安装包

上面的两种方式都要求那台电脑**能访问 github.com**。如果它像这样报错：

> 插件安装失败
> 无法连接 github.com。GitHub 地址和 .tgz 直链不经过安装源，需要本机能直接访问它或配置代理…

说明 pnpm 在解析 Git 地址时连不上 GitHub——「安装源」帮不上忙，GitHub 地址不经过它。这时改用 `dist/` 里已经打好的离线包：

| 文件 | 插件 |
| --- | --- |
| `dist/dsh-plugin-clock-1.0.0.tgz` | 输入框时钟 |
| `dist/local-dsh-session-cleanup-1.1.0.tgz` | 会话清理 |
| `dist/local-dsh-side-chat-1.0.0.tgz` | 侧边聊天 |

1. 把需要的 `.tgz` 拷到那台电脑（U 盘、网盘、聊天工具传输都行），记住它的绝对路径。
2. 插件页 →「添加插件」→ 第一个框粘贴 **tgz 的绝对路径**，例如：

   ```
   C:\Users\28189\Downloads\local-dsh-side-chat-1.0.0.tgz
   ```

3. 第二个框保持默认「npm 官方源」。
4. 安装。

`tgz` 里已经包含 `package.json`、`cordis.patch.yml`、`client.js`、`index.js`、`locale/`、`icon.svg`，安装过程不需要再访问 GitHub。

> 如果那台电脑其实能上网、只是 GitHub 不通，也可以先配代理再走 Git 方式：
>
> ```powershell
> git config --global http.proxy http://127.0.0.1:7890
> git ls-remote https://github.com/yujc94/dsh-plugin-market.git   # 通了再装
> ```
>
> DSH 的安装进程会清理一部分环境变量，所以代理建议写在 `git config` 里，而不是只设 `HTTPS_PROXY`。

## 安装完成后

- 插件页的「已安装」里会出现对应条目，默认是启用状态；界面没变化就先按 `Ctrl+R` 刷新一次页面。
- 装进去的是 Git 依赖，记录在该 profile 的 `package.json` 里，形如：

  ```
  "@local/dsh-side-chat": "github:yujc94/dsh-plugin-market#main&path:/plugins/side-chat"
  ```

- 如果这台机器之前用本地目录装过同名插件，Git 安装会**替换**那条本地依赖记录（本地改动的代码就不再生效）。想保留本地开发版，别用这种方式覆盖。

## 兼容性

| 插件 | 声明的最低 DSH | 说明 |
| --- | --- | --- |
| 输入框时钟 | 索引里写 `>=0.2.0` | 纯界面插件，无宿主依赖 |
| 会话清理 | `>=0.2.2-rc.1` | 用到会话活动查询 / 停止等接口 |
| 侧边聊天 | 索引里写 `>=0.2.0` | 用到侧边栏与工作区接口 |

与当前 DSH 不兼容时，安装会被**回滚**并提示「…与 DSH … 不兼容（要求 …）」，不会留下半装状态。

## 常见报错对照

| 界面提示 | 多半是什么原因 |
| --- | --- |
| 无法识别这个包名或地址：a URL must point at a git repository or a tarball | 地址带了 `/tree/…`、末尾斜杠，或路径段数不对 |
| 无法识别这个包名或地址：not a package name the registry accepts | 填了 `owner/repo` 这种简写 |
| 未找到相关插件 | 走了 npm 源：包名没有发布到 npm（`@local/*` 就是这样） |
| 安装命令失败，原因见安装详情 | 最常见是仓库根目录没有 `package.json`（漏了 `&path:`），或克隆源站超时；点开详情看 pnpm 原始输出 |
| 无法连接 github.com… | 这台机器访问不了 GitHub；Git 地址不走「安装源」，需要代理或换网络 |
| ……与 DSH …… 不兼容 | 插件声明的 `engines.dsh` 高于当前 DSH 版本 |

## 「无法连接 github.com」到底是什么意思

这条提示**不一定是网络问题**。DSH 的判定方式很简单：安装日志里只要出现任何**含 `github.com` 字样的错误行**，就把失败归因为「无法连接该主机」。也就是说，一个 GitHub 返回的普通 **404**（地址写错）也会被显示成「无法连接 github.com」。

典型误判：

```
[ERR_PNPM_FETCH_404] GET https://github.com/yujc94/dsh-plugin-market/main/index.json
```

这不是网络错误，而是**地址本身在 GitHub 上不存在**：

| 地址 | 结果 |
| --- | --- |
| `https://github.com/yujc94/dsh-plugin-market/main/index.json` | ❌ 404（GitHub 网页路径，不是取文件地址） |
| `https://raw.githubusercontent.com/yujc94/dsh-plugin-market/main/index.json` | ✅ 200，这才是索引地址 |
| `https://github.com/yujc94/dsh-plugin-market/blob/main/index.json` | ✅ 200，但返回的是网页 HTML |

0.3.x 的「索引源」对话框在填 Git 仓库地址时，内部用的是 `git+https://github.com/yujc94/dsh-plugin-market.git?path=index.json&ref=main`（走 git 协议，需要那台机器上有 `git`），**不会**拼出上面那个 404 地址。所以日志里出现它，说明它是被当成**依赖地址**塞进了安装：要么是那台电脑的 profile 里残留了这条记录，要么是把它粘进了「添加插件」。

自查那一台电脑（PowerShell）：

```powershell
$p = "$env:USERPROFILE\.dsh\profiles\desktop"
Select-String -Path "$p\package.json" -Pattern "dsh-plugin-market|subagent-codex"
Select-String -Path "$p\pnpm-lock.yaml" -Pattern "dsh-plugin-market/main/index.json|subagent-codex"
```

如果命中 `.../main/index.json` 这种 4 段以上的地址，把对应依赖从 `package.json` 删掉（必要时同时删 `pnpm-lock.yaml` 里那一段），再用正确地址重装。

> 另外，截图日志里还有一条独立的失败：
> `@deepseek-ai/dsh-subagent-codex is not in the npm registry… No authorization header was set`
> 这个包不属于 DSH，也不是本市场的插件，是那台电脑 profile 里的**遗留依赖**。`pnpm add` 会重新解析整个 profile 依赖树，这一条坏掉就足以让整次安装失败——需要单独清掉，否则装什么插件都会报错。

## 修复被写坏的 profile 依赖

如果每次安装都失败，并且日志里出现这两类行：

- `GET https://github.com/<owner>/<repo>/main/index.json`（市场索引地址被当成了插件依赖）
- `@deepseek-ai/dsh-subagent-codex is not in the npm registry…`（这条依赖解析不了）

那**换任何安装方式都会失败**（包括离线 `.tgz`），因为 `pnpm add` 每次都会重新解析整个 profile 的依赖树，一条坏依赖就足以让整次安装失败。

### 自动修复

先**关闭 DSH Desktop**，然后：

```powershell
iwr https://raw.githubusercontent.com/yujc94/dsh-plugin-market/main/docs/repair-profile.ps1 -OutFile "$env:TEMP\repair.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\repair.ps1"
```

脚本会：备份 `package.json` 与 `pnpm-lock.yaml` → 删掉这两类依赖 → 同步清理 `dsh.profile.bundles` → 删除锁文件（下次安装会重建）→ 打印改了什么。

- 只想预览：末尾加 `-WhatIf`
- 想保留 `@deepseek-ai/dsh-subagent-codex`：末尾加 `-KeepSubagentCodex`
- 备份文件在同目录，文件名带时间戳，可随时还原

### 手动修复

编辑 `%USERPROFILE%\.dsh\profiles\desktop\package.json`：

1. 删除 `dependencies` 里值指向 `.../index.json` 的那一条；
2. 删除 `@deepseek-ai/dsh-subagent-codex`；
3. 从 `dsh.profile.bundles` 里删掉这两项对应的名字；
4. 删除同目录的 `pnpm-lock.yaml`。

然后重启 DSH Desktop，再装插件。

> 市场索引**不应该**出现在 `dependencies` 里：0.3.0-rc.1 把索引源保存在设置中，`package.json` 只记录真正的插件包。如果你的 DSH 比 0.3.0-rc.1 更早，并且添加索引源后 `package.json` 里多出一条 URL 依赖，那正是本问题，升级到 0.3.0-rc.1 可以避免再次发生。

## 给维护者：改了插件之后

```powershell
cd C:\Users\hnczt\Documents\dsh-plugin-market
.\market.cmd build        # 重新固定每个插件的 commit
.\market.cmd validate
git add -A; git commit -m "更新插件"; git push
```

`build` 会把「最后一次改动该插件目录的提交」写进索引，所以别人那边只要刷新「发现」就能看到新版本。用 `#main` 那种手动写法则始终安装分支最新代码，不需要重新记 commit。
