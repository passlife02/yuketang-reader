#!/usr/bin/env node
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeBrowser, connectPage, ensureBrowser, isBrowserRunning } from './lib/cdp.mjs';
import { buildSite, listSyncedCourses } from './lib/html.mjs';
import { discoverCourses, createYtClient, getCookiesFromPage, syncCourse, YT_ORIGIN } from './lib/yt.mjs';
import { waitUntil, writeJson, ensureDir } from './lib/util.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PROFILE = process.platform === 'win32'
  ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'yuketang-reader', 'chrome-profile')
  : path.join(os.homedir(), '.yuketang-reader', 'chrome-profile');
const DEFAULT_PORT = 9333;

const HELP = `yuketang-reader — 雨课堂课程资料读取工具

用法：
  node cli.mjs login   [--port 9333] [--profile <目录>] [--timeout 300]
      打开浏览器并扫码登录雨课堂；登录成功后浏览器保持运行。

  node cli.mjs courses [--port 9333] [--profile <目录>] [--out <目录>]
      列出当前账号“我听的课”课程，并写入 output/courses.json。

  node cli.mjs sync (--all | --course <课堂ID|课程名关键词> ...)
      读取所选课程的学习内容、课件图片、试卷与课后测，写入 output/<课堂ID>/。
      同步结束后会自动在 output/ 生成 index.html 和每门课一个 HTML 资料页。

      可用选项：
        --out <目录>         输出目录（默认 ./output）
        --profile <目录>     浏览器用户数据目录（Windows 默认 %LOCALAPPDATA%\yuketang-reader\chrome-profile；其他系统默认 ~/.yuketang-reader/chrome-profile）
        --port <端口>        远程调试端口（默认 9333）
        --leaf <leafId>      只处理指定的学习单元（可重复，用于增量/测试）
        --no-images          只保存课件元数据，不下载幻灯片图片
        --force              重新下载已存在的幻灯片图片
        --skip-slides        跳过课件
        --skip-quizzes       跳过课后测/小测
        --skip-exams         跳过试卷/作业
        --no-html            同步后不自动生成 HTML 资料页

  node cli.mjs html [--out <目录>] [--course <课堂ID|课程名关键词> ...]
      不登录、不联网：根据已经同步到 output 里的数据，重新生成 HTML 资料页。
      output/index.html 是课程总览；每门课程在 output/ 下生成单独的 <课程名>.html，
      课件缩略图、课后测和试卷都可以直接在浏览器里离线查看。

  node cli.mjs stop    [--port 9333]
      关闭由本工具启动的调试浏览器。

  node cli.mjs help
      显示本帮助。
`;

function parseArgs(argv) {
  const opts = { _: [], course: [], leaf: [] };
  const valueKeys = new Set(['port', 'profile', 'out', 'course', 'leaf', 'timeout']);
  const boolKeys = new Set(['all', 'force', 'no-images', 'skip-slides', 'skip-quizzes', 'skip-exams', 'no-html', 'help']);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      opts._.push(...argv.slice(i + 1));
      break;
    }
    if (arg === '-h') {
      opts.help = true;
      continue;
    }
    if (!arg.startsWith('--')) {
      opts._.push(arg);
      continue;
    }
    const raw = arg.slice(2);
    const eq = raw.indexOf('=');
    const key = eq >= 0 ? raw.slice(0, eq) : raw;
    if (boolKeys.has(key)) {
      opts[key] = eq >= 0 ? raw.slice(eq + 1) !== 'false' : true;
      continue;
    }
    if (!valueKeys.has(key)) throw new Error(`未知参数：${arg}`);
    let value;
    if (eq >= 0) value = raw.slice(eq + 1);
    else {
      value = argv[++i];
      if (value == null) throw new Error(`参数 ${arg} 缺少值`);
    }
    if (key === 'course' || key === 'leaf') opts[key].push(value);
    else opts[key] = value;
  }
  return opts;
}

function resolveConfig(opts) {
  const port = opts.port ? Number(opts.port) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port 必须是有效端口号');
  return {
    port,
    profile: path.resolve(opts.profile || DEFAULT_PROFILE),
    out: path.resolve(opts.out || path.join(process.cwd(), 'output')),
  };
}

function printCourses(courses) {
  if (!courses.length) {
    console.log('没有找到课程。');
    return;
  }
  console.table(
    courses.map((c) => ({
      课堂ID: c.classroomId,
      课程: c.title,
      教师: c.teacher,
      班级: c.className,
      学期: c.term ?? '',
    })),
  );
}

function matchCourses(courses, queries) {
  const selected = [];
  for (const query of queries) {
    const q = String(query).trim();
    const exact = courses.find((c) => c.classroomId === q);
    if (exact) {
      selected.push(exact);
      continue;
    }
    const matches = courses.filter((c) => c.title === q || c.title.includes(q) || c.teacher === q || c.className.includes(q));
    if (matches.length === 0) throw new Error(`找不到课程：${q}`);
    if (matches.length > 1) {
      throw new Error(`“${q}”匹配到多门课程，请改用课堂ID或更精确的课程名：\n${matches.map((c) => `  ${c.classroomId}  ${c.title}  ${c.className}`).join('\n')}`);
    }
    selected.push(matches[0]);
  }
  return [...new Map(selected.map((c) => [c.classroomId, c])).values()];
}

async function openPageForConfig(config, { headless = true, url = 'about:blank' } = {}) {
  await ensureBrowser({ port: config.port, profileDir: config.profile, headless, url });
  return connectPage(config.port, { prefer: ['yuketang.cn', 'xuetangx.com'] });
}

async function commandLogin(opts, config) {
  // An earlier `courses` run may have left a headless browser holding this port.
  // Reuse would keep the login page invisible, so close it and open a visible window.
  if (await isBrowserRunning(config.port)) {
    console.log('检测到已有调试浏览器，先关闭它以打开可见的登录窗口……');
    await closeBrowser(config.port);
    await waitUntil(async () => !(await isBrowserRunning(config.port)), 10000, 300);
  }
  const page = await openPageForConfig(config, { headless: false, url: `${YT_ORIGIN}/web` });
  await page.navigate(`${YT_ORIGIN}/web`);
  console.log('已打开雨课堂登录页。请在浏览器窗口中扫码登录，登录成功后会自动继续……');
  const timeoutMs = (Number(opts.timeout) || 300) * 1000;
  const ok = await waitUntil(async () => {
    const href = await page.eval('location.href');
    return href.includes('/v2/web/') && !href.endsWith('/web');
  }, timeoutMs, 2000);
  if (!ok) {
    page.close();
    throw new Error('等待登录超时。请确认已完成扫码；之后可重新运行 login。');
  }
  console.log('登录成功。浏览器保持运行，现在可以执行：node cli.mjs courses');
  page.close();
}

async function commandStop(config) {
  const closed = await closeBrowser(config.port);
  console.log(closed ? '已关闭调试浏览器。' : '没有发现正在运行的调试浏览器。');
}

async function commandCourses(config) {
  const page = await openPageForConfig(config);
  try {
    const courses = await discoverCourses(page);
    ensureDir(config.out);
    writeJson(path.join(config.out, 'courses.json'), courses);
    printCourses(courses);
    console.log(`已写入 ${path.join(config.out, 'courses.json')}（${courses.length} 门）`);
  } finally {
    page.close();
  }
}

async function commandSync(opts, config) {
  if (!opts.all && !opts.course.length) {
    throw new Error('请使用 --all 或 --course <课堂ID|课程名关键词> 指定课程。');
  }
  const page = await openPageForConfig(config);
  try {
    const cookies = await getCookiesFromPage(page);
    const client = createYtClient(cookies);
    const allCourses = await discoverCourses(page);
    if (!allCourses.length) throw new Error('当前账号下没有找到课程；请确认已经在 login 中选择了“我听的课”。');
    const selected = opts.all ? allCourses : matchCourses(allCourses, opts.course);
    if (!selected.length) throw new Error('没有匹配到任何课程。');

    ensureDir(config.out);
    writeJson(path.join(config.out, 'courses.json'), allCourses);
    printCourses(selected);

    const syncOptions = {
      skipSlides: Boolean(opts['skip-slides']),
      skipQuizzes: Boolean(opts['skip-quizzes']),
      skipExams: Boolean(opts['skip-exams']),
      images: !opts['no-images'],
      force: Boolean(opts.force),
      leafFilter: new Set(opts.leaf.map(String)),
    };

    const results = [];
    const failures = [];
    for (const course of selected) {
      console.log(`\n== ${course.title}（课堂ID ${course.classroomId}，${course.teacher}）==`);
      try {
        const report = await syncCourse({
          page,
          client,
          course,
          outRoot: config.out,
          options: syncOptions,
          log: (message) => console.log(message),
        });
        results.push(report);
        console.log(`  完成：课件 ${report.slides?.lectures ?? '-'} 讲 / 测试 ${report.quizzes?.items ?? '-'} 份 / 试卷 ${report.exams?.items ?? '-'} 份 / 错误 ${report.slides?.errors ?? 0}+${report.quizzes?.errors ?? 0}+${report.exams?.errors ?? 0}`);
      } catch (error) {
        failures.push({ classroomId: course.classroomId, title: course.title, error: String(error.message || error) });
        console.error(`  失败：${error.message || error}`);
      }
    }

    writeJson(path.join(config.out, 'sync-report.json'), {
      generatedAt: new Date().toISOString(),
      tasks: selected.map((c) => ({ classroomId: c.classroomId, title: c.title })),
      results,
      failures,
    });
    console.log(`\n输出目录：${config.out}`);
    if (failures.length) console.log(`有 ${failures.length} 门课程出错，详见 sync-report.json`);
    if (!opts['no-html']) {
      try {
        console.log('\n正在生成 HTML 资料页…');
        const site = await buildSite(config.out, { log: (message) => console.log(message) });
        console.log(`HTML 资料页已生成：${site.index}`);
      } catch (error) {
        console.error(`生成 HTML 资料页失败：${error.message || error}`);
        console.error('课程数据已经保存；可先运行 node cli.mjs html 重试生成 HTML。');
      }
    }
  } finally {
    page.close();
  }
}

async function commandHtml(opts, config) {
  if (!fs.existsSync(config.out)) throw new Error(`输出目录不存在：${config.out}。请先运行 sync 下载课程。`);
  const courses = listSyncedCourses(config.out);
  if (!courses.length) throw new Error('输出目录里还没有已同步的课程数据。请先运行 sync 下载课程。');
  let only = null;
  if (opts.course.length) {
    only = new Set(matchCourses(courses, opts.course).map((c) => c.classroomId));
  }
  const site = await buildSite(config.out, { only, log: (message) => console.log(message) });
  console.log(`\nHTML 资料页已生成：${site.index}`);
  console.log('在文件管理器里双击 index.html 即可浏览；每门课程对应一个 HTML 文件。');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const command = opts._.shift() || 'help';
  if (command === '--help' || command === 'help' || opts.help) {
    console.log(HELP);
    return;
  }
  if (opts._.length) throw new Error(`多余的参数：${opts._.join(' ')}`);
  const config = resolveConfig(opts);
  switch (command) {
    case 'login':
      return commandLogin(opts, config);
    case 'stop':
      return commandStop(config);
    case 'courses':
      return commandCourses(config);
    case 'sync':
      return commandSync(opts, config);
    case 'html':
      return commandHtml(opts, config);
    default:
      throw new Error(`未知命令：${command}。使用 node cli.mjs help 查看帮助。`);
  }
}

main().catch((error) => {
  console.error(`错误：${error.message || error}`);
  process.exitCode = 1;
});
