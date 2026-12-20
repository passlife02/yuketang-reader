# yuketang-reader

读取**你自己雨课堂账号**里本来就能看到的课程内容，并把课件幻灯片、试卷和课后测保存为本地 JSON、图片，以及可以直接在浏览器里查看的离线 HTML 资料页的小工具。

> 仅供个人学习备份。请遵守学校、教师和雨课堂/学堂在线的使用规定，不要公开传播课程资料。
> 本项目与雨课堂、学堂在线官方无关，也不提供绕过权限、付费或考试限制的功能。

## 特点

- **Windows 一键图形版**：仓库自带 `yuketang-reader.exe`，双击即可登录、勾选课程并下载（见「Windows 一键版」）。
- **离线 HTML 资料页**：同步完成后自动在输出目录生成 `index.html`（全部课程总览）和每门课一个 `<课程名>.html`；课件缩略图可放大翻页，课后测和试卷的题干、答案、得分、错题都能直接查看，不需要联网。
- **零依赖**：只要求 Node.js 22+ 和本机已安装的 Chrome / Chromium / Edge。
- **复用浏览器登录**：用独立浏览器配置目录，通过扫码登录一次；脚本运行时从浏览器读取 cookie，不另外保存 cookie 文件。
- **自动发现课程**：从“我听的课”页面自动识别课程名、教师、班级、学期与 `classroom_id`，无需改动代码。
- **三类内容**：
  - 课件（`leaf_type` 7 / 8）：幻灯片元数据 + 图片；
  - 试卷/作业（`leaf_type` 5）：`cover`、`show_paper`、`problem_results` 原始 JSON；
  - 课后测（`leaf_type` 9）：成绩记录 `personal_result` + 每题 `problem_shape`。
- **可增量**：已存在的幻灯片图片默认跳过；支持只处理指定学习单元或跳过某一类内容。
- **原始数据可追溯**：输出结构与接口响应一一对应，便于自己再做 PDF、HTML 或 Markdown 整理。

## 环境要求

- Node.js **22 或更新版本**（需要全局 `fetch` 与 `WebSocket`）。
- Chrome、Chromium 或 Edge。
  - 找不到浏览器时可设置环境变量 `CHROME_PATH`（Windows 示例：`set CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe`）。

## Windows 一键版（推荐）

仓库根目录的 `yuketang-reader.exe` 是一个图形界面启动器（C# WinForms，编译自 `launcher/Program.cs`，使用 Windows 自带的 .NET Framework 4.8，无需安装 Visual Studio 或 .NET SDK）。它本身不重复实现接口，只是自动调用本仓库的 `node cli.mjs`，所以仍需先安装 **Node.js 22+** 和 **Chrome / Edge**。

1. 克隆或下载本仓库，双击 `yuketang-reader.exe`。
2. 首次使用点「登录雨课堂」，在打开的浏览器窗口里用微信或雨课堂 App 扫码；登录成功后程序会自动关闭登录窗口并读取课程。
3. 在列表里勾选要下载的课程（默认勾选最新学期的全部课程，可自行取消），选择保存目录。
4. 点「开始下载所选课程」，等待日志显示完成。同步结束后会自动生成 HTML 资料页，并询问是否立即打开；也可以随时点保存目录旁的「打开资料页」（或「打开文件夹」查看原始 `courses.json`、课件图片、试卷与课后测 JSON）。

重新编译启动器（修改 `launcher/Program.cs` 后）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File launcher\build.ps1
```

或 `npm run launcher:build`。启动器额外支持环境变量 `YUKETANG_READER_PROFILE`（浏览器配置目录）、`YUKETANG_READER_OUT`（输出目录）、`YUKETANG_READER_PORT`（调试端口）；`yuketang-reader.exe --diagnose <文件>` 可输出环境诊断，`--version` 查看版本。

小提示：程序打开后会自动检查雨课堂登录状态并读取课程列表；如果提示 `Chrome 已启动但调试端口 9333 未就绪`，新版本会先自动关闭本工具专用配置目录下残留的 Chrome（例如上次运行留下但端口不同的调试浏览器），再重新启动到正确端口。Chrome 的启动详情写入浏览器配置目录下的 `chrome-launch.log`（Windows 默认 `%LOCALAPPDATA%\yuketang-reader\chrome-profile\chrome-launch.log`）。Windows 默认配置目录是 `%LOCALAPPDATA%\yuketang-reader\chrome-profile`；其他系统为 `~/.yuketang-reader/chrome-profile`。

## 快速开始

```bash
git clone https://github.com/passlife02/yuketang-reader.git
cd yuketang-reader

# 1. 打开浏览器，扫码登录雨课堂；成功后浏览器保持运行
node cli.mjs login

# 2. 查看当前账号下“我听的课”的课程列表
node cli.mjs courses

# 3. 读取课程（示例：按课堂ID或课程名关键词选择，可重复多次）
node cli.mjs sync --course 12345678 --course "课程名关键词"
# 或读取全部已发现课程
node cli.mjs sync --all

# 4. 仅根据已经同步好的本地数据重新生成 HTML 资料页（不登录、不联网）
node cli.mjs html
```

默认数据输出到当前目录的 `output/`，该目录已写入 `.gitignore`。直接用浏览器打开 `output/index.html` 就可以查看所有已下载课程；每门课对应单独的 HTML（如 `output/机器学习与智能数据处理.html`）。

## 命令

```text
node cli.mjs login   [--port 9333] [--profile <目录>] [--timeout 300]
node cli.mjs courses [--port 9333] [--profile <目录>] [--out <目录>]
node cli.mjs sync (--all | --course <课堂ID|课程名关键词> ...) [选项]
node cli.mjs html    [--out <目录>] [--course <课堂ID|课程名关键词> ...]
node cli.mjs stop    [--port 9333]
node cli.mjs help
```

### 账号安全与登录

- 工具会启动一个独立的浏览器配置目录：Windows 默认在 `%LOCALAPPDATA%\yuketang-reader\chrome-profile`，其他系统默认在 `~/.yuketang-reader/chrome-profile`。
- 登录只能通过 `login` 命令在浏览器窗口中扫码完成。
- 工具不会另外保存 cookie 文件；cookie 只在运行时从浏览器读取到内存中，用于调用你当前账号本来就有权限访问的接口。
- 登录状态保存在你本机的浏览器配置目录中（Windows 默认 `%LOCALAPPDATA%\yuketang-reader\chrome-profile`，其他系统默认 `~/.yuketang-reader/chrome-profile`），它和 `output/` 都不应提交到仓库。
- `stop` 只关闭监听本工具调试端口的浏览器。若你同时用这个端口调试其他东西，请勿执行 `stop`。

### `sync` 选项

| 选项 | 说明 |
|---|---|
| `--all` | 处理“我听的课”中发现的全部课程（包括历史学期，第一次使用建议先加 `--no-images` 试跑） |
| `--course <值>` | 选择课程；可以是 `classroom_id` 或课程名关键词，可重复 |
| `--out <目录>` | 输出目录，默认 `./output` |
| `--profile <目录>` | 浏览器用户数据目录，Windows 默认 `%LOCALAPPDATA%\yuketang-reader\chrome-profile`，其他系统默认 `~/.yuketang-reader/chrome-profile` |
| `--port <端口>` | Chrome 远程调试端口，默认 `9333` |
| `--leaf <leafId>` | 只处理指定学习单元，可重复；用于增量或调试 |
| `--no-images` | 不下载幻灯片图片，只保存元数据 JSON |
| `--force` | 重新下载已存在的幻灯片图片 |
| `--skip-slides` | 跳过课件 |
| `--skip-quizzes` | 跳过课后测 |
| `--skip-exams` | 跳过试卷/作业 |
| `--no-html` | 同步结束后不自动生成 HTML 资料页（之后仍可运行 `node cli.mjs html`） |
| `--timeout <秒>` | 仅 `login` 使用：等待扫码的超时时间，默认 300 秒 |

## 输出结构

```text
output/
├─ courses.json                 # 发现的课程列表
├─ sync-report.json             # 本次运行汇总
├─ index.html                   # 离线资料页：全部课程总览
├─ <课程名>.html                # 离线资料页：每门课程单独的课件/课后测/试卷
└─ <classroom_id>/
   ├─ course.json               # 课程元信息（名称、教师、班级、学期…）
   ├─ chapters.json             # 章节接口原始响应
   ├─ report.json               # 本课程统计
   ├─ slides/
   │  ├─ 01_<leafId>_<name>.json
   │  └─ 01_<leafId>_<name>/<presentationId>/001.jpg …
   ├─ exams/
   │  └─ 07_<leafId>_<name>.json   # cover / showPaper / problemResults
   └─ quizzes/
      └─ 01_<leafId>_<name>.json   # leafInfo / personalResult / shapes
```

说明：

- 每门课的 HTML 只引用同目录下的图片，不引用网络脚本或在线样式；整个 `output/` 文件夹复制/移动到别处后仍可离线打开。生成 HTML 不会额外下载图片，只会使用已同步到本地的课件图片与答题图片。
- 如果同步时用了 `--no-images` 或只下载了部分幻灯片图片，HTML 里仍会显示课件目录与已有图片；概览会标明已保存的图片数量，重新同步补全图片后运行 `node cli.mjs html` 即可更新资料页。
- `node cli.mjs html --course <关键词>` 可以只生成指定课程；生成过程不会调用雨课堂接口，也不需要登录。
- 文件名前缀按章节中的学习单元顺序编号；名称经过 Windows 兼容清理。
- 一个课件包含多份 PPT 时，`presentations` 数组会保留原始顺序；图片按 `presentationId` 分目录。
- JSON 中保留了雨课堂接口的部分原始字段（包括答案、得分、成绩记录等）。这些是你的个人学习数据，**不要提交到公开仓库**。
- 幻灯片图片地址带有时效签名。工具不会把签名 URL 写入 JSON，只保存下载后的本地文件。

## 读取流程与接口

本项目只调用登录用户能访问的页面和接口。核心流程如下：

1. **登录**：启动本地 Chrome，打开 `https://www.yuketang.cn/web`，用户扫码后页面进入 `/v2/web/index`。
2. **课程发现**：打开 `/v2/web/index`，点击 `#tab-student`（我听的课），从 `.lesson-cardS` 卡片及 Vue `cardData` 读取课程信息。
3. **章节树**：进入课程学习内容页 `/v2/web/studentLog/<classroom_id>?tab=content`，从 `studycontent` iframe 的地址 `/pro/lms/<sign>/<classroom_id>/...` 取 `sign`，然后请求：

   ```text
   GET /mooc-api/v1/lms/learn/course/chapter?cid=<cid>&sign=<sign>&term=latest&classroom_id=<cid>
   ```

4. **学习单元详情**（课件/试卷）：

   ```text
   GET /edu_admin/leaf_level_info/?leaf_level_id=<leafId>&no_loading=false&term=latest&classroom_id=<cid>
   ```

   返回的 `courseware_id`：课件用于 `lesson_id`，试卷用于 `exam_id`。

5. **课件**：

   ```text
   GET /api/v3/classroom-report/student/lesson-info?lesson_id=<lessonId>
   GET /api/v3/classroom-report/student/ppt?lesson_id=<lessonId>&presentationId=<pid>
   ```

   `data.slideList[].cover` 是幻灯片图片地址，下载后保存为 `001.jpg`、`002.jpg`…

6. **课后测**：

   ```text
   GET /mooc-api/v1/lms/learn/leaf_info/<cid>/<leafId>/?classroom_id=<cid>
   GET /v2/api/web/quiz/personal_result?classroom_id=<cid>&quiz_id=<quizId>
   GET /v2/api/web/quiz/problem_shape?classroom_id=<cid>&quiz_id=<quizId>&problem_id=<problemId>
   ```

   其中 `quizId` 来自 `leaf_info.data.content_info.leaf_type_id`；后两个接口会返回你的作答、正确答案与题型图形。

7. **试卷/作业**：雨课堂同一时间只允许打开一份试卷，所以工具按顺序在同一个标签页里跳转：

   ```text
   https://www.yuketang.cn/v2/web/trans/<cid>/<examId>?noLeftMenu=1&is_chapter=1&node_id=<chapterId>&status=4&isFrom=2
   ```

   页面跳到 `https://examination.xuetangx.com/result/<examId>` 后，在页面上下文中请求：

   ```text
   GET https://examination.xuetangx.com/exam_room/cover?exam_id=<examId>
   GET https://examination.xuetangx.com/exam_room/show_paper?exam_id=<examId>
   GET https://examination.xuetangx.com/exam_room/problem_results?exam_id=<examId>
   ```

   接口返回的 `errcode` / `errmsg` 都会原样保存在 JSON 中。例如部分场次会返回“未到试卷查看时间”或“试卷尚未提交”，工具不会绕过这些限制。

所有 `yuketang.cn` 接口带有 `XTBZ: ykt` 与当前浏览器 cookie；cookie 通过 CDP 的 `Network.getAllCookies` 在运行时读取。

## 常见问题

**提示未登录 / 课程列表为空**

先运行 `node cli.mjs login` 完成扫码；如果后台浏览器还开着但登录已过期：

```bash
node cli.mjs stop
node cli.mjs login
```

**打开课程时没有找到 iframe / sign**

确认账号已加入该课程、课程仍在学期内，并且网页版能正常打开“学习内容”。平台改版后页面结构可能变化，需要更新选择器。

**某次试卷题目为空**

看 `exams/*.json` 中的 `showPaper.body.errcode`。像 `10007`（未到查看时间）、`10107`（试卷尚未提交）属于平台限制；工具仍会保存封面、成绩接口能返回的记录。

**有些学习单元没有课件**

雨课堂里部分课堂活动本身没有挂 PPT，或雨课堂内课程内容为空；工具会在 `slide*.json` 里写入 `errors`，并在日志里显示问题数量。

**图片下载中途中断**

重新执行相同的 `sync` 命令即可。已下载的图片会自动跳过；需要全部重下可加 `--force`。

**平台改版**

本项目基于 2026 年末的雨课堂网页版接口编写，属于非官方接口。若接口或页面结构变化，请根据 `lib/yt.mjs` 中的 URL 和选择器更新代码。

## 隐私和合规

- 不要把 `output/`、浏览器配置目录（Windows 默认 `%LOCALAPPDATA%\yuketang-reader\`，其他系统默认 `~/.yuketang-reader/`）或任何 cookie 提交到 Git 仓库。
- 工具不会上传数据到第三方，也没有遥测。
- 工具只尝试读取当前登录账号本来就能看到的内容，不绕过权限、付费或考试时间限制。
- 课程课件、试题的版权归学校、教师或平台所有；公开传播前请自行确认授权。

## License

[MIT](./LICENSE)
