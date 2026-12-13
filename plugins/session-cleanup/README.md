# 会话清理（Session cleanup）

DSH（DeepSeek Harness）桌面端插件：在会话列表的右键菜单中加入 **「删除会话…」**，用于彻底清理归档或普通的对话。

## 环境要求

- DSH **0.2.2-rc.1** 或更新版本（desktop / web profile）
- 无需其它依赖；Host 端使用 Node 内置模块，Client 端只依赖宿主提供的 React

## 安装

### 方式一：Plugin Manager 页面（推荐）

1. 把 `dsh-session-cleanup-1.1.0.tgz` 复制到目标电脑；
2. 打开 DSH → 左侧 **Plugins（插件）** 页；
3. 在安装入口填入该文件的**绝对路径**（例如 `C:\Users\you\Downloads\dsh-session-cleanup-1.1.0.tgz`），或解压后的 `session-cleanup` 文件夹路径；
4. 安装完成后，确认「会话清理 / Session cleanup」处于启用状态。

> 如果当前版本的安装框只接受包名/URL 而不接受本地路径，请用方式二。

### 方式二：命令行

```powershell
dsh plugin --profile <你的 profile 名> add "C:\Users\you\Downloads\dsh-session-cleanup-1.1.0.tgz"
```

也可以传解压后的文件夹路径。`add` 默认会启用该 bundle；如未启用，可在 Plugins 页打开「会话清理」。

### 方式三：直接使用源码目录

把压缩包里的 `session-cleanup` 文件夹放到目标电脑任意位置，然后按方式二的路径形式安装：

```powershell
dsh plugin --profile <你的 profile 名> add "D:\plugins\session-cleanup"
```

## 使用

1. 在左侧会话列表的任意一行上**右键**（或点行尾「…」）；
2. 选择底部的 **「删除会话…」**；
3. 确认 **「永久删除」**。

删除时会：

- 先停止该会话正在运行的回合、后台任务、子代理、活动提醒（排队输入会被丢弃）；
- 删除会话日志目录；
- 删除投影缓存记录；
- 解除置顶、移出工作区，并**保持归档**（归档行默认隐藏）；
- 广播删除事件，页面上的行立即消失；删除记录写入台账，刷新页面也不会复活。

**当前正在查看的会话不允许删除**，请先切换到其它会话。

## 已知限制

Harness 没有“卸载单个已打开会话”的公开接口：打开过的会话会在 Host 进程内常驻到重启。插件通过“归档隐藏 + 删除台账”让这些幽灵行在界面上消失；重启 DSH 后内存残留才会真正释放，台账与悬空归档 id 也会自动清理。

## 卸载

- Plugin Manager 页面：找到「会话清理」→ 移除；
- 或命令行：

```powershell
dsh plugin --profile <你的 profile 名> remove @local/dsh-session-cleanup
```

## 包内容

| 文件 | 作用 |
|---|---|
| `index.js` | Host 半：删除接口、停止运行中的工作、日志/缓存/归档清理、删除台账 |
| `client.js` | Client 半：右键菜单项、确认框、Toast、台账应用 |
| `cordis.patch.yml` | bundle 的插入行 |
| `locale/en.json`、`locale/zh.json` | 插件页显示名与描述 |
| `icon.svg` | 插件图标 |

## 版本

1.1.0 — 首版可分发版本：停止并删除、归档隐藏、Host 删除台账、页面立即移除。
