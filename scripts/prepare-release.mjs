import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import AdmZip from 'adm-zip'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Invalid release version: ${version}`)
const dist = join(root, 'dist')
const share = join(dist, 'share')
const installer = `AbilityDraftPlus-Setup-${version}-x64.exe`
const portable = `AbilityDraftPlus-Portable-${version}-x64.exe`
for (const name of [installer, portable]) {
  if (!(await stat(join(dist, name))).isFile()) throw new Error(`Missing build artifact: ${name}`)
}
await mkdir(share, { recursive: true })
// This directory contains only generated release files. Refuse unexpected folders.
for (const entry of await readdir(share, { withFileTypes: true })) {
  if (!entry.isFile()) throw new Error(`Unexpected directory in release output: ${entry.name}`)
}
for (const name of await readdir(share)) await unlink(join(share, name))
for (const name of [installer, portable]) await copyFile(join(dist, name), join(share, name))

const instructions = `Dota 2 Ability Draft Plus 中文分享版 ${version}

适用系统：Windows 10/11，64 位。无需安装 Node.js 或其他开发工具。

推荐：解压 ZIP 后双击 ${portable} 即可启动。
长期使用：运行 ${installer}，按向导安装，可创建桌面和开始菜单快捷方式。
免安装版仍会在 Windows 用户目录保存设置和数据；请不要同时运行两个版本。

首次使用
1. 界面和 Dota 英雄、技能名称默认简体中文。
2. 已附带技能统计数据、识别模型及常用分辨率布局，可以直接开始。
3. 在设置中按需调整“单技能选位规则”和 ggxgg 系数，公式选位越低越优先。
4. 打开 Dota 2，进入技能征召。主界面点击“激活悬浮窗”。
5. 选技界面加载完后按 Ctrl+Shift+S 扫描。选技过程中按 Ctrl+Shift+R 重新扫描。
6. 需要个性化推荐时，在悬浮窗选择自己的位置和英雄模型。
7. 识别位置不准确时，检查游戏分辨率并使用校准功能。

GGXGG 榜单
点击左侧「英雄」下方的「GGXGG 榜单」，查看普通技能、终极技能和英雄模型的混合排名。
推荐选位越小越优先。点击推荐选位、胜率、高分段胜率、平均选位可切换排序方向。
用中英文名称搜索或按类型、分类筛选时，总榜名次保持不变。点击技能名即可编辑「后」「控」「A」分类。
榜单读取已保存的 GGXGG 公式和当前 Windrun 数据。高分段胜率独立更新，缺失时显示「—」。

本局技能分布
扫描后可在悬浮窗查看物理后期、控制和法系 AOE 的整局总数、剩余数量和场均。
选技格子和技能名称旁的「后」「控」「A」分别对应这三类，马蹄践踏这样的技能会同时标「控」和「A」。
以内置的 Windrun 7.41f 快照为例，332,889 局按默认分类统计，每局平均有 10.2 个物理后期、12.5 个控制、17.7 个法系 AOE。
如果一局只有 3 个控制，面板会提示「偏少，优先抢」。点开类别可查看还剩哪些技能。数量前的 ≥ 表示还有格子待确认。
在主界面的「技能」页可逐项修改分类或恢复默认。下次重扫会一起更新标记、本局数量和场均。

数据与更新
在仪表盘或「数据」页点击「导入 Windrun JSON」，选择下载的 abilities.json 即可刷新整体统计。
如果旧版在技能 5441 处报错，升级后可直接重试原文件。程序会离线补齐「多重施法」、贝格至友及其四个技能。
在线数据更新、Twitch 等功能依赖相应网络服务。首次使用 OCR 会联网下载英文识别数据。
截图上传和崩溃上报需要单独配置，本分享版默认未配置。
中文分享版默认关闭应用内自动更新。新版可从公开发布页下载，也可以把下载链接直接发给朋友。
升级时请先退出旧版，再运行新版安装器或免安装程序。
下载地址为 https://github.com/jjhe2020/ability-draft-plus/releases
本机的账号、Twitch 配对、玩家资料和个人设置没有包含在分享包内。

Windows 提示
此个人分发版没有商业代码签名。首次启动可能出现“Windows 已保护你的电脑”；
可用发布页附带的 SHA256SUMS.txt 核对文件，再根据系统提示选择运行。

完整项目及发布记录：https://github.com/jjhe2020/ability-draft-plus
基于 Tiarin Hino 的 Ability Draft Plus 项目修改，原 ISC 许可证见 LICENSE.txt。
`
// GitHub sanitizes non-ASCII asset names to default.txt. Keep attachment names ASCII.
const instructionsName = 'README-zh-CN.txt'
await writeFile(join(share, instructionsName), '\uFEFF' + instructions.replaceAll('\n', '\r\n'), 'utf8')
await copyFile(join(root, 'LICENSE'), join(share, 'LICENSE.txt'))

const zipName = `AbilityDraftPlus-${version}-Windows-x64.zip`
const zip = new AdmZip()
for (const name of [portable, 'LICENSE.txt']) zip.addLocalFile(join(share, name))
zip.addFile('使用说明.txt', await readFile(join(share, instructionsName)))
zip.writeZip(join(share, zipName))

const assetNames = [installer, portable, zipName, instructionsName, 'LICENSE.txt']
const checksums = []
for (const name of assetNames) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(join(share, name))) hash.update(chunk)
  checksums.push(`${hash.digest('hex')}  ${name}`)
}
await writeFile(join(share, 'SHA256SUMS.txt'), checksums.join('\n') + '\n', 'utf8')
await writeFile(join(share, 'release-notes.md'), `# 中文分享版 v${version}

## 新增 GGXGG 榜单

- 在左侧「英雄」下方打开「GGXGG 榜单」，一起查看普通技能、终极技能和英雄模型。推荐选位按本机保存的公式和完整 Windrun 数据计算，数值越小越优先。
- 点击推荐选位、胜率、高分段胜率或平均选位可切换排序。支持中英文搜索和类型筛选，始终保留总榜名次。高分段胜率缺失时显示「—」。
- 可按「后」「控」「A」筛选物理后期、控制和法系 AOE 技能。点击技能名即可修改分类，与「技能」页和覆盖层共用设置。
- 图标随客户端离线提供。升级保留本机数据，无需重新导入已经成功导入的 JSON。

## Windows x64 下载与升级

- 长期使用可下载 **${installer}** 按向导安装。免安装版请解压 **${zipName}**，双击其中的 EXE。
- 附中文使用说明、ISC 许可证和 SHA-256 校验文件。公开发布页和安装文件都可以直接分享。
- 中文分享版内置识别模型和统计快照，支持自定义选位、ggxgg 系数。应用内自动更新默认关闭，升级时请先退出旧版。

安装包版本以本次 Release 标签和应用「关于」页面为准。
`, 'utf8')
console.log(`Release ${version} prepared in ${share}`)
for (const name of [...assetNames, 'SHA256SUMS.txt']) {
  console.log(`${name}: ${((await stat(join(share, name))).size / 1024 / 1024).toFixed(1)} MiB`)
}
