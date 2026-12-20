import path from 'node:path';
import {
  USER_AGENT,
  cookieHeader,
  downloadFile,
  ensureDir,
  getJson,
  runPool,
  safeName,
  sleep,
  waitUntil,
  writeJson,
} from './util.mjs';

export const YT_ORIGIN = 'https://www.yuketang.cn';
export const EXAM_ORIGIN = 'https://examination.xuetangx.com';

const EXTRACT_CARDS = String.raw`(() => {
  const cards = [...document.querySelectorAll('.lesson-cardS')];
  return cards.map((card) => {
    let vue = null;
    let node = card;
    for (let i = 0; i < 15 && node; i++, node = node.parentElement) {
      if (node.__vue__) { vue = node.__vue__; break; }
    }
    const data = vue && vue.$props && vue.$props.cardData ? vue.$props.cardData : null;
    const h1 = card.querySelector('h1');
    const teacherEl = card.querySelector('.teacherName');
    const classEl = card.querySelector('.className');
    const course = data && data.course ? data.course : {};
    return {
      title: (h1 ? h1.innerText : (course.name || course.title || '')).trim(),
      teacher: (teacherEl ? teacherEl.innerText : ((data && data.teacher && data.teacher.name) || '')).trim(),
      className: (classEl ? classEl.innerText : ((data && data.name) || '')).trim(),
      classroomId: data && data.classroom_id != null ? String(data.classroom_id) : null,
      term: data && data.term != null ? data.term : null,
      role: data && data.role != null ? data.role : null,
    };
  }).filter((c) => c.title && c.classroomId);
})()`;

export function createYtClient(cookies) {
  const headers = {
    Cookie: cookieHeader(cookies, YT_ORIGIN),
    XTBZ: 'ykt',
    Referer: `${YT_ORIGIN}/`,
    'User-Agent': USER_AGENT,
    Accept: 'application/json, text/plain, */*',
  };
  async function json(url) {
    const absolute = url.startsWith('http') ? url : `${YT_ORIGIN}${url}`;
    return getJson(absolute, headers);
  }
  return { headers, json };
}

export function getCookiesFromPage(page) {
  return page.send('Network.getAllCookies').then((r) => r.cookies || []);
}

export async function discoverCourses(page) {
  await page.navigate(`${YT_ORIGIN}/v2/web/index`);
  await sleep(1500);

  let state = null;
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      state = await page.eval(`({
        url: location.href,
        path: location.pathname,
        text: document.body ? document.body.innerText.slice(0, 1200) : '',
        cards: document.querySelectorAll('.lesson-cardS').length
      })`);
    } catch {
      state = null;
    }
    if (state) {
      // Logged-out visits to /v2/web/index redirect to /web?next=/v2/web/index...
      // so checking the URL substring is not enough: inspect the pathname.
      const isLoginPage = /扫码登录|账号登录/.test(state.text) && !/^\/v2\/web\//.test(state.path || '');
      if (isLoginPage) throw new Error('未登录雨课堂。请先运行：node cli.mjs login');
      if (state.url.includes('/v2/web/') && state.cards > 0) break;
    }
    await sleep(700);
  }

  await page.eval(`(() => {
    const tab = document.querySelector('#tab-student');
    if (tab && !tab.classList.contains('is-active')) tab.click();
  })()`);

  await waitUntil(async () => {
    const count = await page.eval(`document.querySelectorAll('.lesson-cardS').length`);
    return count > 0;
  }, 12000, 600);

  const courses = await page.eval(EXTRACT_CARDS);
  return (courses || []).filter((c) => c.classroomId);
}

export async function getCourseSign(page, classroomId) {
  await page.navigate(`${YT_ORIGIN}/v2/web/studentLog/${encodeURIComponent(classroomId)}?tab=content`);
  let frameUrl = null;
  const ok = await waitUntil(async () => {
    const srcs = await page.eval(`[...document.querySelectorAll('iframe')].map((f) => f.src)`);
    frameUrl = (srcs || []).find((u) => /\/pro\/lms\/[^/]+\//.test(u));
    return Boolean(frameUrl);
  }, 30000, 700);
  if (!ok) {
    const current = await page.eval('location.href').catch(() => '');
    throw new Error(`未能打开课程内容页（classroom_id=${classroomId}，当前：${current}）。`);
  }
  const match = frameUrl.match(/\/pro\/lms\/([^/]+)\//);
  return decodeURIComponent(match[1]);
}

export async function getChapters(client, classroomId, sign) {
  const url = `/mooc-api/v1/lms/learn/course/chapter?cid=${encodeURIComponent(classroomId)}&sign=${encodeURIComponent(sign)}&term=latest&classroom_id=${encodeURIComponent(classroomId)}`;
  const raw = await client.json(url);
  if (!raw || raw.success === false || !raw.data) throw new Error('获取章节列表失败，登录可能已过期。');
  const leaves = [];
  for (const section of raw.data.course_chapter || []) {
    for (const leaf of section.section_leaf_list || section.chapter_leaf_list || []) {
      leaves.push({
        leafId: String(leaf.id),
        name: String(leaf.name || '').trim() || String(leaf.id),
        leafType: Number(leaf.leaf_type),
        chapterId: leaf.chapter_id ?? null,
        order: leaf.order ?? null,
      });
    }
  }
  return { raw, leaves };
}

export async function leafLevelInfo(client, classroomId, leafId) {
  const info = await client.json(
    `/edu_admin/leaf_level_info/?leaf_level_id=${encodeURIComponent(leafId)}&no_loading=false&term=latest&classroom_id=${encodeURIComponent(classroomId)}`,
  );
  if (info?.msg || !info?.courseware_id) {
    throw new Error(info?.msg || 'leaf_level_info 未返回 courseware_id');
  }
  return info;
}

export async function leafInfo(client, classroomId, leafId) {
  return client.json(
    `/mooc-api/v1/lms/learn/leaf_info/${encodeURIComponent(classroomId)}/${encodeURIComponent(leafId)}/?classroom_id=${encodeURIComponent(classroomId)}`,
  );
}

function slideFileStem(seq, leaf) {
  return `${seq}_${leaf.leafId}_${safeName(leaf.name)}`;
}

function selectedLeaves(leaves, leafFilter) {
  return leaves.map((leaf, index) => ({ leaf, seq: String(index + 1).padStart(2, '0') }))
    .filter(({ leaf }) => !leafFilter || leafFilter.size === 0 || leafFilter.has(String(leaf.leafId)));
}

/**
 * Download the slide metadata + slide images for every lecture / preview item (leaf_type 7 and 8).
 */
export async function extractSlides({ client, classroomId, leaves, courseDir, images = true, force = false, leafFilter, log }) {
  const records = [];
  for (const { leaf, seq } of selectedLeaves(leaves, leafFilter)) {
    if (leaf.leafType !== 7 && leaf.leafType !== 8) continue;
    const stem = slideFileStem(seq, leaf);
    const record = {
      classroomId,
      leafId: leaf.leafId,
      name: leaf.name,
      leafType: leaf.leafType,
      activityId: null,
      lessonId: null,
      lessonInfo: null,
      presentations: [],
      errors: [],
    };
    try {
      const level = await leafLevelInfo(client, classroomId, leaf.leafId);
      record.activityId = level.activity_id ?? null;
      record.lessonId = level.courseware_id != null ? String(level.courseware_id) : null;
      const lesson = await client.json(`/api/v3/classroom-report/student/lesson-info?lesson_id=${encodeURIComponent(record.lessonId)}`);
      const lessonData = lesson?.data || {};
      record.lessonInfo = {
        lessonName: lessonData.lessonName || '',
        teacherName: lessonData.teacherName || '',
        presentationIds: (lessonData.presentationIds || []).map(String),
      };
      for (const presentationId of record.lessonInfo.presentationIds) {
        const pres = { presentationId, slideCount: 0, slides: [], errors: [] };
        try {
          const ppt = await client.json(
            `/api/v3/classroom-report/student/ppt?lesson_id=${encodeURIComponent(record.lessonId)}&presentationId=${encodeURIComponent(presentationId)}`,
          );
          const slideList = (ppt?.data?.slideList || []).filter((s) => s && s.cover);
          slideList.sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0));
          pres.slideCount = slideList.length;
          if (images) {
            const dir = path.join(courseDir, 'slides', stem, presentationId);
            ensureDir(dir);
            const jobs = slideList.map((slide, i) => ({
              slide,
              file: path.join(dir, `${String(slide.index ?? i + 1).padStart(3, '0')}.jpg`),
              index: slide.index ?? i + 1,
            }));
            await runPool(jobs, async (job) => {
              const rel = path.posix.join('slides', stem, presentationId, path.basename(job.file));
              try {
                await downloadFile(job.slide.cover, job.file, {
                  force,
                  headers: {
                    Referer: `${YT_ORIGIN}/`,
                    'User-Agent': USER_AGENT,
                    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
                  },
                });
                pres.slides.push({ index: job.index, file: rel });
              } catch (error) {
                pres.errors.push(`slide ${job.index}: ${String(error.message || error)}`);
              }
            }, 8);
            pres.slides.sort((a, b) => Number(a.index) - Number(b.index));
          }
        } catch (error) {
          pres.errors.push(String(error.message || error));
        }
        record.presentations.push(pres);
      }
      if (record.presentations.length === 0) record.errors.push('该讲没有可用的 PPT');
    } catch (error) {
      record.errors.push(String(error.message || error));
    }
    writeJson(path.join(courseDir, 'slides', `${stem}.json`), record);
    const count = record.presentations.reduce((sum, p) => sum + p.slideCount, 0);
    const errCount = record.errors.length + record.presentations.reduce((sum, p) => sum + p.errors.length, 0);
    log?.(`  [课件] ${String(seq).padStart(2, '0')} ${leaf.name}：${count} 页${errCount ? `（${errCount} 个问题）` : ''}`);
    records.push(record);
  }
  return records;
}

/**
 * Fetch exam cover / show_paper / problem_results for every exam-type leaf (leaf_type 5).
 * The trans route switches the exam session in the same browser tab; exams are fetched sequentially.
 */
export async function extractExams({ page, client, classroomId, leaves, courseDir, leafFilter, log }) {
  const records = [];
  for (const { leaf, seq } of selectedLeaves(leaves, leafFilter)) {
    if (leaf.leafType !== 5) continue;
    const stem = slideFileStem(seq, leaf);
    const record = {
      classroomId,
      leafId: leaf.leafId,
      name: leaf.name,
      leafType: leaf.leafType,
      chapterId: leaf.chapterId,
      examId: null,
      cover: null,
      showPaper: null,
      problemResults: null,
      errors: [],
    };
    try {
      const level = await leafLevelInfo(client, classroomId, leaf.leafId);
      record.examId = level.courseware_id != null ? String(level.courseware_id) : null;
      if (!record.examId) throw new Error('leaf_level_info 未返回 exam/courseware id');
      const transUrl = `${YT_ORIGIN}/v2/web/trans/${encodeURIComponent(classroomId)}/${encodeURIComponent(record.examId)}?noLeftMenu=1&is_chapter=1&node_id=${encodeURIComponent(leaf.chapterId ?? '')}&status=4&isFrom=2`;
      await page.navigate(transUrl);
      const arrived = await page.waitForUrl(
        (url) => url.includes('examination.xuetangx.com') && url.includes(`/result/${record.examId}`),
        35000,
      );
      if (!arrived) {
        const target = await page.currentTarget();
        throw new Error(`未跳到试卷页面（当前：${target?.url || '未知'}）`);
      }
      await sleep(1200);
      const cover = await pageFetch(page, `${EXAM_ORIGIN}/exam_room/cover?exam_id=${encodeURIComponent(record.examId)}`);
      const showPaper = await pageFetch(page, `${EXAM_ORIGIN}/exam_room/show_paper?exam_id=${encodeURIComponent(record.examId)}`);
      const problemResults = await pageFetch(page, `${EXAM_ORIGIN}/exam_room/problem_results?exam_id=${encodeURIComponent(record.examId)}`);
      record.cover = cover;
      record.showPaper = showPaper;
      record.problemResults = problemResults;
      for (const [name, response] of [['cover', cover], ['show_paper', showPaper], ['problem_results', problemResults]]) {
        if (!response.ok) record.errors.push(`${name}: ${response.error || `HTTP ${response.status}`}`);
      }
    } catch (error) {
      record.errors.push(String(error.message || error));
    }
    writeJson(path.join(courseDir, 'exams', `${stem}.json`), record);
    const showErrors = record.showPaper?.body?.errcode && record.showPaper.body.errcode !== 0
      ? `：${record.showPaper.body.errmsg || record.showPaper.body.msg || record.showPaper.body.errcode}`
      : '';
    log?.(`  [试卷] ${String(seq).padStart(2, '0')} ${leaf.name}${record.errors.length ? `（${record.errors.length} 个问题）` : ''}${showErrors}`);
    records.push(record);
    await sleep(500);
  }
  return records;
}

async function pageFetch(page, url) {
  const expression = `(async () => {
    try {
      const res = await fetch(${JSON.stringify(url)}, { credentials: 'include' });
      const text = await res.text();
      let body = null;
      try { body = JSON.parse(text); } catch {}
      return { ok: res.ok, status: res.status, body, text: body == null ? text.slice(0, 4000) : null };
    } catch (error) {
      return { ok: false, status: 0, body: null, text: null, error: String(error) };
    }
  })()`;
  try {
    return (await page.eval(expression)) || { ok: false, status: 0, error: '页面无返回' };
  } catch (error) {
    return { ok: false, status: 0, error: String(error.message || error) };
  }
}

/**
 * Fetch personal_result + problem_shape for every quiz-type leaf (leaf_type 9).
 */
export async function extractQuizzes({ client, classroomId, leaves, courseDir, leafFilter, log }) {
  const records = [];
  for (const { leaf, seq } of selectedLeaves(leaves, leafFilter)) {
    if (leaf.leafType !== 9) continue;
    const stem = slideFileStem(seq, leaf);
    const record = {
      classroomId,
      leafId: leaf.leafId,
      name: leaf.name,
      leafType: leaf.leafType,
      quizId: null,
      leafInfo: null,
      personalResult: null,
      shapes: {},
      errors: [],
    };
    try {
      const info = await leafInfo(client, classroomId, leaf.leafId);
      record.leafInfo = info?.data || info;
      const quizId = info?.data?.content_info?.leaf_type_id;
      if (quizId == null) throw new Error('leaf_info 未返回 quiz id (content_info.leaf_type_id)');
      record.quizId = String(quizId);
      const pr = await client.json(
        `/v2/api/web/quiz/personal_result?classroom_id=${encodeURIComponent(classroomId)}&quiz_id=${encodeURIComponent(record.quizId)}`,
      );
      record.personalResult = pr;
      if (pr?.errcode && pr.errcode !== 0) record.errors.push(pr.errmsg || pr.msg || `errcode ${pr.errcode}`);
      const problems = [...(pr?.data?.objective_result_list || []), ...(pr?.data?.subjective_result_list || [])];
      const ids = [...new Set(problems.map((p) => p.problem_id).filter((id) => id != null))];
      for (const problemId of ids) {
        try {
          const shape = await client.json(
            `/v2/api/web/quiz/problem_shape?classroom_id=${encodeURIComponent(classroomId)}&quiz_id=${encodeURIComponent(record.quizId)}&problem_id=${encodeURIComponent(problemId)}`,
          );
          record.shapes[String(problemId)] = shape;
          if (shape?.errcode && shape.errcode !== 0) record.errors.push(`problem ${problemId}: ${shape.errmsg || shape.msg || shape.errcode}`);
        } catch (error) {
          record.errors.push(`problem ${problemId}: ${String(error.message || error)}`);
        }
        await sleep(120);
      }
    } catch (error) {
      record.errors.push(String(error.message || error));
    }
    writeJson(path.join(courseDir, 'quizzes', `${stem}.json`), record);
    log?.(`  [课后测] ${String(seq).padStart(2, '0')} ${leaf.name}${record.errors.length ? `（${record.errors.length} 个问题）` : ''}`);
    records.push(record);
    await sleep(150);
  }
  return records;
}

export async function syncCourse({ page, client, course, outRoot, options, log }) {
  const classroomId = course.classroomId;
  const courseDir = path.join(outRoot, classroomId);
  ensureDir(courseDir);
  writeJson(path.join(courseDir, 'course.json'), course);

  const sign = await getCourseSign(page, classroomId);
  const { raw, leaves } = await getChapters(client, classroomId, sign);
  writeJson(path.join(courseDir, 'chapters.json'), raw);

  const leafFilter = options.leafFilter;
  const report = {
    classroomId,
    title: course.title,
    teacher: course.teacher,
    className: course.className,
    chapterCount: leaves.length,
    slides: null,
    quizzes: null,
    exams: null,
    errors: [],
  };

  if (!options.skipSlides) {
    const records = await extractSlides({
      client,
      classroomId,
      leaves,
      courseDir,
      images: options.images !== false,
      force: Boolean(options.force),
      leafFilter,
      log,
    });
    report.slides = {
      lectures: records.length,
      withSlides: records.filter((r) => r.presentations.some((p) => p.slideCount > 0)).length,
      totalSlides: records.reduce((sum, r) => sum + r.presentations.reduce((s, p) => s + p.slideCount, 0), 0),
      errors: records.reduce((sum, r) => sum + r.errors.length + r.presentations.reduce((s, p) => s + p.errors.length, 0), 0),
    };
  }

  if (!options.skipQuizzes) {
    const records = await extractQuizzes({
      client,
      classroomId,
      leaves,
      courseDir,
      leafFilter,
      log,
    });
    report.quizzes = {
      items: records.length,
      withResult: records.filter((r) => r.personalResult && r.personalResult.errcode === 0 && r.personalResult.data).length,
      errors: records.reduce((sum, r) => sum + r.errors.length, 0),
    };
  }

  if (!options.skipExams) {
    const records = await extractExams({
      page,
      client,
      classroomId,
      leaves,
      courseDir,
      leafFilter,
      log,
    });
    report.exams = {
      items: records.length,
      fetched: records.filter((r) => !r.errors.length).length,
      errors: records.reduce((sum, r) => sum + r.errors.length, 0),
    };
  }

  writeJson(path.join(courseDir, 'report.json'), report);
  return report;
}
