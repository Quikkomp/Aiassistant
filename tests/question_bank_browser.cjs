// UI acceptance with mocked AI/upload responses. No paid API or user data is used.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require('C:/Users/10657/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '..');
const site = path.join(root, 'local_chat_site');
const out = path.join(root, 'output', 'ui-review');
fs.mkdirSync(out, { recursive: true });
let banks = [];
let files = [];
let generatedRequest;
let practiceEnabled = false, failGrade = false, failFeedback = false;
const practice = {round_id: 'a'.repeat(32), answers: []};
let pauseGeneration=false, failGeneration=false, releaseGeneration, generationStarted;
const reply = 'Q1 [fill_blank]\n水在标准大气压下的冰点是 ____ 摄氏度。\n\nQ2 [multiple_choice]\n哪个温度对应冰点？\nA. 0°C\nB. 10°C\nC. 30°C\nD. 100°C';
const template = fs.readFileSync(path.join(site, 'templates', 'index.html'), 'utf8')
  .replace(/\{\{\s*url_for\('static', filename='([^']+)'\)\s*\}\}/g, '/static/$1')
  .replace(/\{% if not auth.authenticated %\}[^]*?\{% endif %\}/g, '')
  .replace(/\{% if auth.authenticated %\}hidden\{% endif %\}/g, 'hidden')
  .replace(/\{\{[^]*?\}\}/g, 'Student');
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/' || url.pathname === '/profile') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(template); return;
  }
  if (url.pathname.startsWith('/static/')) {
    const file = path.join(site, url.pathname);
    if (!fs.existsSync(file)) { res.statusCode = 404; res.end(); return; }
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : 'image/png');
    res.end(fs.readFileSync(file)); return;
  }
  let body = '';
  for await (const chunk of req) body += chunk;
  const data = req.headers['content-type']?.includes('application/json') ? JSON.parse(body || '{}') : {};
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const send = obj => res.end(JSON.stringify(obj));
  if (url.pathname === '/api/question_sets') return send({ ok: true, banks, limit: 10 });
  if (url.pathname.startsWith('/api/practice/banks/')) return send({ok:true,practice:practiceEnabled ? practice : null});
  if (url.pathname === `/api/practice/rounds/${practice.round_id}/answers`) {
    if (failGrade) {res.statusCode=502;return send({ok:false,msg:'模拟批改失败，请重试。'});}
    const grade = {verdict:data.index===0?'partial':'correct',score:data.index===0?65:100,
      explanation:'补充推导过程。',reference_answer:'0 摄氏度'};
    const result = `Result: ${data.index===0?'Partially correct':'Correct'}\nScore: ${grade.score}/100\nBrief explanation: ${grade.explanation}\nReference answer: ${grade.reference_answer}`;
    practice.answers=practice.answers.filter(a=>a.index!==data.index);
    practice.answers.push({index:data.index,answer:data.answer,grade,feedback:result,status:'graded',updated_at:Date.now()/1000});
    return send({ok:true,grade,result,practice});
  }
  if (url.pathname === '/api/kb_status') return send({ ok: true, ready: files.length > 0, files, total_files: files.length });
  if (url.pathname === '/api/past_exam/list') return send({ ok: true, questions: [{ id: 1, source_file: '示例试卷.pdf', question_type: 'short_answer', question: 'Explain a concept.' }] });
  if (url.pathname === '/api/upload') { files = ['课程资料.txt']; return send({ ok: true, saved: files, total_files: 1 }); }
  if (url.pathname === '/api/material/import_url') {
    if(data.url.includes('invalid')) {res.statusCode=400;return send({ok:false,msg:'链接无法读取'});}
    files.push('url_course.txt'); return send({ok:true,saved:['url_course.txt'],total_files:files.length});
  }
  if (url.pathname === '/api/chat') {
    generatedRequest = data;
    if(pauseGeneration)await new Promise(resolve=>{releaseGeneration=resolve;generationStarted?.();});
    if(failGeneration) {res.statusCode=502;return send({ok:false,msg:'模拟生成失败，请重试。'});}
    const bank = { id: String(banks.length + 1), title: data.bank_title || '课程练习', created_at: new Date().toISOString(), reply,
      questions: reply.split(/\n\n/), settings: data, progress: {}, version: 0 };
    banks.unshift(bank); return send({ ok: true, reply, bank });
  }
  if (url.pathname.endsWith('/progress')) {
    const bank = banks.find(b => b.id === url.pathname.split('/')[3]);
    if (!bank || data.version !== bank.version) { res.statusCode = 409; return send({ ok: false, msg: 'Version conflict' }); }
    bank.progress = {...data.progress,_server_saved_at:Date.now()/1000}; bank.version++; return send({ ok: true, version: bank.version });
  }
  if (url.pathname === '/api/grade') return send({ ok: true, result: 'Result: Correct\nReference answer: 0°C\nBrief explanation: Water freezes at zero Celsius.' });
  if (url.pathname === '/api/scenario_question') return send({ ok: true, scenario_question: 'Q1 [short_answer]\n请说明冰点在实际生活中的应用。' });
  if (url.pathname === '/api/exam_feedback') {
    if(failFeedback){res.statusCode=502;return send({ok:false,msg:'模拟反馈失败'});}
    return send({ ok: true, round_id: 1, feedback: '本轮练习已完成。' });
  }
  return send({ ok: true });
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try { browser = await chromium.launch({ headless: true }); }
  catch (_) { browser = await chromium.launch({ headless: true, channel: 'msedge' }); }
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  const settleLibrary = async () => {
    await page.evaluate(async () => {
      window.scrollTo({top:0,behavior:'instant'});
      await Promise.all(document.querySelector('#bank-library-view').getAnimations({subtree:true})
        .map(a=>a.finished.catch(()=>{})));
    });
  };
  page.on('pageerror', err => errors.push(err.message));
  try {
    await page.goto(base);
    await page.locator('#create-bank-btn').waitFor();
    assert.equal(await page.locator('#bank-library-view').isVisible(), true);
    assert.equal(await page.locator('.bank-navigation .bank-nav-icon').count(),6);
    assert.ok(await page.locator('.bank-navigation .bank-nav-icon').evaluateAll(icons=>icons.every(icon=>icon.tagName.toLowerCase()==='svg'&&icon.getAttribute('aria-hidden')==='true'&&icon.getAttribute('focusable')==='false'&&getComputedStyle(icon).width==='22px'&&getComputedStyle(icon).height==='22px')));
    assert.equal(await page.locator('#nav-library .bank-nav-icon').evaluate(icon=>getComputedStyle(icon).color),'rgb(65, 109, 245)');
    assert.equal(await page.locator('.bank-navigation a[href="/profile"]').count(), 0);
    assert.equal(await page.locator('.bank-sidebar-bottom a[href="/profile"]').isVisible(), true);
    assert.equal(await page.locator('.bank-sidebar-bottom > p').textContent(), 'MetaThink AI & STEAM Lab@XJTLU');
    assert.equal(await page.locator('.auth-footer-credit').textContent(), 'MetaThink AI & STEAM Lab@XJTLU');
    assert.ok(await page.locator('.bank-profile-link').evaluate(el=>el.getBoundingClientRect().top > innerHeight * .7));
    await settleLibrary();
    await page.screenshot({ path: path.join(out, 'library-desktop.png'), fullPage: true });
    await page.locator('#create-bank-btn').click();
    assert.equal(await page.locator('#create-bank-dialog').isVisible(), true);
    assert.equal(await page.locator('#creator-details').getAttribute('open'), null);
    assert.equal(await page.locator('.creator-composer > .creator-suggestions [data-prompt-example]').count(), 4);
    assert.deepEqual(await page.locator('.bank-navigation button').evaluateAll(nodes=>nodes.map(n=>n.id)), ['nav-library','nav-practice','nav-review','nav-templates','nav-exams','nav-groups']);
    assert.ok(await page.locator('.bank-sidebar-bottom > p').evaluate(e=>getComputedStyle(e).whiteSpace==='nowrap'&&e.scrollWidth<=e.clientWidth));
    assert.ok(await page.locator('#creator-details').evaluate(e=>e.compareDocumentPosition(document.querySelector('.creator-resources'))&Node.DOCUMENT_POSITION_FOLLOWING));
    assert.equal(await page.locator('#import-url-btn [data-bank-i18n]').innerText(),'上传 URL');
    const buttonsInline=()=>page.evaluate(()=>{const a=document.querySelector('#import-materials-btn').getBoundingClientRect(),b=document.querySelector('#import-url-btn').getBoundingClientRect();return Math.abs(a.top-b.top)<2&&b.left>=a.right;});
    assert.ok(await buttonsInline());
    await page.locator('[data-prompt-example="choice"]').click();assert.ok((await page.locator('#user-input').inputValue()).includes('单项选择题'));
    await page.locator('#import-url-btn').click();await page.locator('#creator-url-input').fill('https://example.com/invalid');await page.locator('#creator-url-submit').click();
    await page.locator('#creator-message').filter({hasText:'链接无法读取'}).waitFor();assert.equal(await page.locator('#creator-url-submit').isDisabled(),false);
    let releaseUrl, markUrl;const urlGate=new Promise(resolve=>releaseUrl=resolve),urlStarted=new Promise(resolve=>markUrl=resolve);
    const waitUrl=async route=>{markUrl();await urlGate;await route.continue();};await page.route('**/api/material/import_url',waitUrl);
    await page.locator('#creator-url-input').fill('https://example.com/course');await page.locator('#creator-url-submit').click();await urlStarted;
    assert.equal(await page.locator('#close-creator-btn').isDisabled(),true);assert.equal(await page.locator('#send-btn').isDisabled(),true);
    await page.keyboard.press('Escape');assert.equal(await page.locator('#create-bank-dialog').isVisible(),true);
    releaseUrl();
    await page.locator('#creator-message').filter({hasText:'自动选中'}).waitFor();assert.equal(await page.locator('.material-checkbox[value="url_course.txt"]').isChecked(),true);
    await page.unroute('**/api/material/import_url',waitUrl);
    assert.equal(await page.locator('#creator-url-panel').isVisible(),false);
    assert.equal(await page.locator('.creator-composer-footer [data-prompt-example]').count(), 0);
    const promptStyles = await page.locator('[data-prompt-example]').evaluateAll(buttons => buttons.map(el => {
      const s = getComputedStyle(el);
      return { border: s.borderTopWidth, background: s.backgroundColor, animation: s.animationName, delay: parseFloat(s.animationDelay) };
    }));
    assert.ok(promptStyles.every(s => s.border === '0px' && s.background === 'rgba(0, 0, 0, 0)' && s.animation === 'promptReveal'));
    assert.ok(promptStyles[0].delay < promptStyles[1].delay && promptStyles[1].delay < promptStyles[2].delay);
    await page.locator('[data-prompt-example="basics"]').click();
    assert.equal((await page.locator('#user-input').inputValue()).includes('5 道基础概念填空题'), true);
    assert.equal(await page.locator('.bank-name-label').evaluate(el => getComputedStyle(el).color), 'rgb(66, 81, 106)');
    await page.locator('#user-input').fill('根据上传资料生成两道题，包含一道填空和一道选择。');
    await page.locator('#bank-title-input').fill('基础概念练习');
    await page.locator('#file-input').setInputFiles({ name: '课程资料.txt', mimeType: 'text/plain', buffer: Buffer.from('Water freezes at zero Celsius.') });
    await page.waitForFunction(() => document.querySelectorAll('.material-checkbox').length === 1);
    await page.locator('#creator-details > summary').click();
    await page.locator('#past-exam-style-toggle').check();
    await page.locator('#past-exam-template-source').selectOption('示例试卷.pdf');
    assert.equal(await page.locator('.exam-db-meta-line span').first().innerText(),'简答题');
    assert.equal(await page.locator('.exam-db-delete-btn').first().innerText(),'删除');
    await page.screenshot({ path: path.join(out, 'creator-settings-desktop.png'), fullPage: true });
    await page.locator('#creator-details > summary').click();
    await page.screenshot({ path: path.join(out, 'creator-desktop.png'), fullPage: true });
    pauseGeneration=true;
    const started=new Promise(resolve=>generationStarted=resolve);
    await page.locator('#send-btn').click();await started;
    await page.locator('#creator-generation-overlay').waitFor({state:'visible'});
    assert.equal(await page.locator('[data-bank-i18n="generatingTitle"]').innerText(),'正在生成并审题');
    assert.ok((await page.locator('[data-bank-i18n="generatingHint"]').innerText()).includes('通过后才会保存'));
    assert.equal(await page.locator('#create-bank-dialog').getAttribute('aria-busy'),'true');
    assert.equal(await page.locator('#creator-dialog-scroll').evaluate(el=>el.inert),true);
    assert.equal(await page.locator('#close-creator-btn').isDisabled(),true);
    assert.equal(await page.locator('.creator-generation-bolt').evaluate(el=>getComputedStyle(el).animationName),'creatorBoltBounce');
    assert.equal(await page.locator('.creator-generation-bolt').evaluate(el=>getComputedStyle(el).animationIterationCount),'infinite');
    await page.keyboard.press('Escape');assert.equal(await page.locator('#create-bank-dialog').isVisible(),true);
    await page.screenshot({path:path.join(out,'creator-generating-desktop.png'),fullPage:true});
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const center=await page.locator('#creator-generation-overlay').evaluate(el=>{
      const a=el.getBoundingClientRect(),b=document.querySelector('#create-bank-dialog').getBoundingClientRect();
      return {x:Math.abs(a.x+a.width/2-b.x-b.width/2),y:Math.abs(a.y+a.height/2-b.y-b.height/2)};
    });assert.ok(center.x<2&&center.y<2);
    await page.screenshot({path:path.join(out,'creator-generating-mobile.png'),fullPage:true});
    await page.evaluate(()=>document.body.classList.add('dark-theme'));
    await page.screenshot({path:path.join(out,'creator-generating-dark-mobile.png'),fullPage:true});
    await page.evaluate(()=>document.body.classList.remove('dark-theme'));
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await page.locator('.creator-generation-bolt').evaluate(el=>getComputedStyle(el).animationName),'none');
    assert.equal(await page.locator('#creator-generation-overlay').isVisible(),true);
    await page.emulateMedia({reducedMotion:'no-preference'});await page.setViewportSize({width:1440,height:1000});
    pauseGeneration=false;releaseGeneration();
    await page.locator('.bank-open-btn').waitFor();
    assert.equal(generatedRequest.style_template_only, true);
    assert.deepEqual(generatedRequest.selected_docs, ['课程资料.txt']);
    assert.deepEqual(generatedRequest.selected_past_exam_ids, [1]);
    assert.equal(generatedRequest.message.includes('两道题'), true);
    assert.equal(await page.locator('#create-bank-dialog').isVisible(), false);
    assert.equal(await page.locator('#creator-generation-overlay').getAttribute('hidden'),'');
    assert.equal(await page.locator('#creator-dialog-scroll').evaluate(el=>el.inert),false);
    await settleLibrary();
    await page.screenshot({ path: path.join(out, 'library-saved-desktop.png'), fullPage: true });
    await page.locator('.bank-open-btn').click();
    await page.locator('.feedback-action-buttons').waitFor();
    await page.locator('.practice-numbers button').last().click();
    await page.locator('.question-choice-btn').first().waitFor();
    await page.locator('.practice-numbers button').first().click();
    assert.equal(await page.locator('.question-card-body').innerText().then(s=>s.includes('[fill_blank]')),false);
    const toolSizes = () => page.locator('.feedback-action-buttons button').evaluateAll(buttons =>
      buttons.map(b => [b.offsetLeft, b.offsetWidth, b.offsetHeight]));
    const ungradedSizes = await toolSizes();
    await page.screenshot({path:path.join(out,'workspace-ungraded.png'),fullPage:true});
    await page.locator('#theme-toggle-btn').click();
    await page.waitForFunction(()=>document.querySelector('#scenario-entry-btn').getAnimations().length===0);
    await page.screenshot({path:path.join(out,'workspace-dark.png'),fullPage:true});
    await page.locator('#theme-toggle-btn').click();
    assert.ok(await page.evaluate(()=>{
      const sheet=document.querySelector('.left-panel').getBoundingClientRect();
      const prev=document.querySelector('#exam-prev-btn').getBoundingClientRect();
      const next=document.querySelector('#exam-next-btn').getBoundingClientRect();
      if(!(prev.right<=sheet.left && next.left>=sheet.right && prev.left>=0 && next.right<=innerWidth)) throw new Error(JSON.stringify({sheet:sheet.toJSON(),prev:prev.toJSON(),next:next.toJSON(),viewport:innerWidth}));
      return prev.right<=sheet.left && next.left>=sheet.right && prev.left>=0 && next.right<=innerWidth;
    }),'Desktop navigation stays outside the answer sheet');
    assert.equal(await page.locator('.feedback-tools > summary').count(),0);
    assert.equal(await page.locator('.feedback-action-buttons').isVisible(),true);
    assert.equal(await page.locator('.feedback-response-group').count(), 0);
    assert.equal(await page.locator('.feedback-learning-group .explain-btn').isDisabled(),true);
    assert.equal(await page.locator('.feedback-learning-group button:disabled').count(), 2);
    assert.equal(await page.locator('.feedback-action-hint').isVisible(), true);
    await page.locator('.answer-input').fill('0');
    await page.waitForFunction(() => document.querySelector('#bank-save-status').textContent === '已保存');
    await page.locator('.submit-btn').click();
    await page.locator('.grade-result').getByText('批改结果：正确').waitFor();
    assert.equal(await page.locator('#logout-btn').innerText(),'退出登录');
    assert.equal(await page.locator('.feedback-reference').innerText(),'参考答案：0°C');
    assert.equal(await page.locator('.feedback-learning-group .explain-btn').isDisabled(),false);
    assert.equal(await page.locator('.feedback-action-hint').isVisible(), false);
    await page.locator('#exam-next-btn').click();
    await page.locator('.question-choice-btn').first().click();
    await page.locator('#back-to-bank-btn').click();
    await page.reload();
    await page.locator('.bank-open-btn').click();
    await page.locator('.question-choice-btn.selected').waitFor();
    assert.equal(await page.locator('.question-choice-btn.selected').count(), 1);
    await page.locator('#exam-prev-btn').click();
    assert.equal(await page.locator('.answer-input').inputValue(), '0');
    for (const selector of ['.practice-score-details > summary']) {
      const summary = page.locator(selector);
      const initial = await summary.evaluate(el => {
        const style = getComputedStyle(el);
        return { background: style.backgroundColor, height: el.getBoundingClientRect().height, color: style.color };
      });
      assert.ok(initial.height >= 44, 'Disclosure has a touch-friendly hit area');
      assert.equal(initial.color, 'rgb(53, 84, 165)');
      await summary.hover();
      await page.waitForFunction(({ selector, background }) => getComputedStyle(document.querySelector(selector)).backgroundColor !== background,
        { selector, background: initial.background });
      await summary.focus();
      await page.keyboard.press('Enter');
      assert.equal(await summary.evaluate(el => el.parentElement.open), true);
      await page.keyboard.press('Enter');
      assert.equal(await summary.evaluate(el => el.parentElement.open), false);
    }
    await page.mouse.move(0, 0);
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.feedback-action-buttons button')).every(el => el.getAnimations().every(animation => animation.playState === 'finished')));
    const actionStyles = await page.locator('.feedback-action-buttons button').evaluateAll(buttons => buttons.map(el => ({ height: el.getBoundingClientRect().height, background: getComputedStyle(el).backgroundColor })));
    assert.ok(actionStyles.every(s => s.height >= 34 && s.height <= 40));
    assert.ok(ungradedSizes.every(([,width]) => width >= 80 && width <= 135));
    assert.deepEqual(await toolSizes(),ungradedSizes);
    assert.equal(actionStyles.length,3);
    assert.equal(actionStyles[2].background, 'rgb(234, 240, 255)');
    await page.locator('.feedback-tools').screenshot({path:path.join(out,'compact-tools.png')});
    let releaseExplain;
    const holdExplain = new Promise(resolve => { releaseExplain=resolve; });
    await page.route('**/api/explain_detailed',async route=>{
      await holdExplain;
      await route.fulfill({json:{ok:true,explanation:'冰点为零摄氏度。'}});
    },{times:1});
    await page.locator('.feedback-tools .explain-btn').click();
    await page.locator('.feedback-tools .explain-btn[aria-busy=true]').waitFor();
    assert.deepEqual(await toolSizes(),ungradedSizes);
    releaseExplain();
    await page.locator('#explain-modal-content').getByText('冰点为零摄氏度。').waitFor();
    await page.locator('#explain-close-btn').click();
    assert.deepEqual(await toolSizes(),ungradedSizes);
    await page.locator('.feedback-tools .ask-ai-btn').click();
    assert.equal(await page.locator('#question-qa-panel').isVisible(), true);
    assert.deepEqual(await toolSizes(),ungradedSizes);
    let releaseSimilar;
    const holdSimilar = new Promise(resolve => { releaseSimilar=resolve; });
    await page.route('**/api/scenario_question',async route=>{await holdSimilar;await route.continue();},{times:1});
    await page.locator('#scenario-entry-btn').click();
    await page.locator('#scenario-entry-btn[aria-busy=true]').waitFor();
    assert.deepEqual(await toolSizes(),ungradedSizes);
    releaseSimilar();
    await page.locator('#scenario-modal').waitFor({state:'visible'});
    assert.equal(await page.locator('#scenario-modal').isVisible(), true);
    assert.doesNotMatch(await page.locator('#scenario-modal-question').innerText(),/short_answer/);
    await page.locator('#scenario-modal-answer').fill('0');
    await page.locator('#scenario-submit-btn').click();
    await page.locator('#scenario-modal-result').getByText('批改结果：正确').waitFor();
    await page.locator('#scenario-close-btn').click();
    await page.locator('#scenario-entry-btn').click();
    await page.locator('#scenario-modal-result').getByText('参考答案：0°C').waitFor();
    await page.locator('#scenario-close-btn').click();
    assert.deepEqual(await toolSizes(),ungradedSizes);
    assert.equal(await page.locator('#question-qa-panel').isVisible(), true);
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.feedback-action-buttons button')).every(el => el.getAnimations().every(animation => animation.playState === 'finished')));
    await page.screenshot({ path: path.join(out, 'feedback-actions-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.locator('.feedback-tools .understand-btn, .feedback-tools .dont-understand-btn').count(),0);
    assert.ok(await page.evaluate(()=>{
      const prev=document.querySelector('#exam-prev-btn').getBoundingClientRect(),next=document.querySelector('#exam-next-btn').getBoundingClientRect();
      return Math.abs(prev.top-next.top)<1 && prev.right<=next.left;
    }),'Mobile navigation occupies one row');
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.screenshot({ path: path.join(out, 'feedback-actions-mobile.png'), fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator('#exam-next-btn').click();
    assert.equal(await page.locator('.question-choice-btn').count(), 4);
    await page.locator('#exam-prev-btn').click();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({ path: path.join(out, 'practice-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(out, 'practice-mobile.png'), fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator('#back-to-bank-btn').click();
    await page.locator('#create-bank-btn').click();
    await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-prompt-example]')).every(el => getComputedStyle(el).opacity === '1'));
    await page.screenshot({ path: path.join(out, 'creator-mobile.png'), fullPage: true });
    assert.ok(await buttonsInline(),'Document and URL buttons stay on the same row on mobile');
    await page.locator('#import-url-btn').click();await page.screenshot({path:path.join(out,'creator-url-mobile.png'),fullPage:true});
    assert.equal(await page.locator('#creator-url-panel').isVisible(),true);await page.locator('#import-url-btn').click();
    await page.locator('[data-prompt-example="challenge"]').click();
    assert.equal((await page.locator('#user-input').inputValue()).includes('5 道高难度简答题'), true);
    assert.equal(await page.evaluate(() => document.querySelector('#create-bank-dialog').scrollWidth <= document.querySelector('#create-bank-dialog').clientWidth), true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.locator('[data-prompt-example="basics"]').evaluate(el => getComputedStyle(el).animationName), 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // A failed generation stops the animation and preserves the prompt for retry.
    pauseGeneration=true;failGeneration=true;
    const failedStart=new Promise(resolve=>generationStarted=resolve);
    const preservedPrompt=await page.locator('#user-input').inputValue();
    await page.locator('#send-btn').click();await failedStart;
    await page.locator('#creator-generation-overlay').waitFor({state:'visible'});
    pauseGeneration=false;releaseGeneration();
    await page.locator('#creator-message').getByText('模拟生成失败，请重试。',{exact:true}).waitFor();
    assert.equal(await page.locator('#creator-generation-overlay').isVisible(),false);
    assert.equal(await page.locator('#create-bank-dialog').getAttribute('aria-busy'),'false');
    assert.equal(await page.locator('#creator-dialog-scroll').evaluate(el=>el.inert),false);
    assert.equal(await page.locator('#send-btn').isEnabled(),true);
    assert.equal(await page.locator('#user-input').inputValue(),preservedPrompt);
    failGeneration=false;
    await page.locator('#creator-details > summary').click();
    assert.equal(await page.evaluate(() => document.querySelector('#create-bank-dialog').scrollWidth <= document.querySelector('#create-bank-dialog').clientWidth), true);
    await page.locator('#close-creator-btn').click();
    await page.screenshot({ path: path.join(out, 'library-mobile.png'), fullPage: true });
    assert.equal(await page.locator('.bank-profile-link').isVisible(), true);
    assert.equal(await page.locator('.bank-sidebar-bottom [data-bank-i18n="storage"]').count(), 0);
    assert.equal(await page.locator('.bank-page-heading [data-bank-i18n="librarySubtitle"]').evaluate(el => getComputedStyle(el).color), 'rgb(97, 113, 135)');
    await page.locator('.bank-capacity-wrap').focus();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#bank-capacity-help')).visibility === 'visible');
    assert.equal(await page.locator('#bank-capacity-help').evaluate(el => getComputedStyle(el).visibility), 'visible');
    await page.setViewportSize({ width: 1440, height: 1000 });
    const original = banks[0];
    await page.setViewportSize({width:900,height:900});
    assert.ok(await page.locator('.bank-sidebar-bottom > p').evaluate(e=>e.scrollWidth<=e.clientWidth),'Credit fits the tablet sidebar without wrapping');
    await page.setViewportSize({width:1440,height:1000});
    const sampleTitles = ['高等数学 · 微积分','英语阅读与写作','线性代数基础','现代物理学','生物学 · 细胞结构','数据结构与算法','线性代数基础','根据所选资料生成 5 道基础概念填空题，难度偏低。'];
    banks = sampleTitles.map((title,i)=>({...original,id:'sample-'+i,title,
      questions:Array(10).fill(original.questions[0]),progress:{answeredFlags:Array([4,10,0,7,2,0,10,0][i]).fill(true)},version:0}));
    await page.reload();
    await page.waitForFunction(()=>document.querySelectorAll('.bank-open-btn').length===8);
    await page.mouse.move(0,0);
    await settleLibrary();
    const transparentBooks=()=>page.locator('.bank-tile,.bank-open-btn').evaluateAll(els=>els.every(el=>{
      const css=getComputedStyle(el);
      return css.backgroundColor==='rgba(0, 0, 0, 0)' && css.boxShadow==='none' && css.borderTopWidth==='0px';
    }));
    assert.ok(await transparentBooks());
    assert.equal(await page.locator('.bank-book-cover:visible').evaluateAll(els=>new Set(els.map(e=>e.dataset.design)).size),8);
    assert.ok(await page.locator('.bank-grid use').evaluateAll(els=>els.every(el=>el.getBBox().height>80)));
    await page.screenshot({path:path.join(out,'bookshelf.png'),fullPage:true});
    await page.locator('.bank-open-btn').first().hover();
    await settleLibrary();
    assert.ok(await transparentBooks());
    assert.equal(await page.locator('.bank-delete-btn').first().evaluate(el=>getComputedStyle(el).opacity),'1');
    await page.locator('[data-filter="active"]').click();
    assert.equal(await page.locator('.bank-open-btn:visible').count(),3);
    await page.locator('[data-filter="done"]').click();
    assert.equal(await page.locator('.bank-open-btn:visible').count(),2);
    await page.locator('#bank-search').fill('线性代数');
    assert.equal(await page.locator('.bank-open-btn:visible').count(),1);
    await page.locator('#bank-search').fill('not found');
    await page.locator('#bank-no-matches button').click();
    assert.equal(await page.locator('.bank-open-btn:visible').count(),8);
    await page.locator('#theme-toggle-btn').click();
    await settleLibrary();
    assert.ok(await transparentBooks());
    await page.screenshot({path:path.join(out,'bookshelf-dark.png'),fullPage:true});
    await page.locator('#theme-toggle-btn').click();
    for (const width of [320,390,768,1920]) {
      await page.setViewportSize({width,height:844});
      await settleLibrary();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Library width '+width);
      if(width===390) await page.screenshot({path:path.join(out,'bookshelf-mobile.png'),fullPage:true});
    }
    await page.setViewportSize({width:1440,height:1000});
    banks = Array.from({ length: 9 }, (_, i) => ({ ...original, id: `capacity-${i}`, title: `练习 ${i + 1}`, progress: {}, version: 0 }));
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#bank-capacity').textContent.includes('9 / 10'));
    assert.equal(await page.locator('#bank-capacity-warning').textContent(), '还可创建 1 组题目。');
    await page.locator('#create-bank-btn').click();
    assert.equal((await page.locator('#creator-capacity-hint').textContent()).includes('最后一个可用位置'), true);
    await page.locator('#close-creator-btn').click();
    banks.push({ ...original, id: 'capacity-10', progress: {}, version: 0 });
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#bank-capacity').classList.contains('is-full'));
    await page.locator('#create-bank-btn').click();
    assert.equal(await page.locator('#create-bank-dialog').isVisible(), false);
    assert.equal((await page.locator('#bank-page-message').textContent()).includes('题库已满'), true);
    await page.locator('#lang-toggle-btn').click();
    assert.equal(await page.locator('#bank-capacity').textContent(), '10 / 10 sets saved');
    assert.equal((await page.locator('#bank-capacity-warning').textContent()).includes('Library full'), true);
    await page.locator('#lang-toggle-btn').click();
    await settleLibrary();
    await page.screenshot({ path: path.join(out, 'library-full-desktop.png'), fullPage: true });
    // New practice contracts: typed marks, retryable failures and server restoration.
    practiceEnabled=true; banks=[{...original,id:'verified',progress:{},version:0}];
    await page.reload(); await page.locator('.bank-open-btn').click();
    await page.locator('.answer-input').fill('0'); failGrade=true;
    await page.locator('.submit-btn').click();
    await page.locator('.grade-result').getByText(/模拟批改失败/).waitFor();
    assert.equal(await page.evaluate(()=>answeredFlags[0]),false);
    failGrade=false; await page.locator('.submit-btn').click();
    await page.locator('.grade-result').getByText('得分：65/100').waitFor();
    assert.equal(await page.locator('.feedback-result').innerText(),'批改结果：部分正确');
    await page.locator('#lang-toggle-btn').click();
    await page.locator('.grade-result').getByText('Result: Partially correct').waitFor();
    assert.equal(await page.locator('.feedback-score').innerText(),'Score: 65/100');
    await page.locator('#lang-toggle-btn').click();
    assert.equal(await page.locator('.feedback-explanation').innerText(),'简要解析：补充推导过程。');
    assert.deepEqual(await page.evaluate(()=>Object.keys(I18N.en).filter(key=>!I18N.zh[key])),[]);
    assert.equal(await page.evaluate(()=>questionGrades[0].score),65);
    // A newer unsubmitted draft must remain a draft after refresh.
    await page.locator('.answer-input').fill('新草稿');
    assert.equal(await page.evaluate(()=>answeredFlags[0]),false);
    await page.waitForFunction(()=>document.querySelector('#bank-save-status').textContent==='已保存');
    await page.reload(); await page.locator('.bank-open-btn').click();
    await page.locator('.answer-input').waitFor();
    assert.equal(await page.locator('.answer-input').inputValue(),'新草稿');
    assert.equal(await page.evaluate(()=>answeredFlags[0]),false);
    await page.locator('.answer-input').fill('0'); await page.locator('.submit-btn').click();
    await page.locator('.grade-result').getByText('得分：65/100').waitFor();
    // Restore from the server even if the browser progress snapshot is lost.
    await page.locator('#back-to-bank-btn').click();
    await page.waitForFunction(()=>document.querySelector('#bank-save-status').textContent==='已保存');
    banks[0].progress={}; await page.reload(); await page.locator('.bank-open-btn').click();
    await page.locator('.grade-result').getByText('得分：65/100').waitFor();
    assert.equal(await page.locator('.answer-input').inputValue(),'0');
    await page.locator('#exam-next-btn').click(); await page.locator('.question-choice-btn').first().click();
    failFeedback=true; await page.locator('.submit-btn').click();
    await page.getByRole('button',{name:'重试生成反馈',exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>computeRoundScoreFromEvaluations()),83);
    assert.equal(await page.evaluate(()=>wrongQuestions.some(q=>q.verdict==='partial')),true);
    failFeedback=false; await page.getByRole('button',{name:'重试生成反馈',exact:true}).click();
    await page.locator('#exam-feedback').getByText('本轮练习已完成。',{exact:true}).waitFor();
    assert.equal(await page.locator('.completion-review-btn').first().innerText(),'查看作答');
    practiceEnabled=false;
    banks=[{...original,id:'biology',title:'细胞的能量代谢',
      questions:['Q1 [short_answer]\n细胞的主要能量货币是什么？',original.questions[1]],progress:{},version:0}];
    await page.reload();await page.locator('.bank-open-btn').click();
    await page.route('**/api/grade',route=>route.fulfill({json:{ok:true,
      result:'Result: Incorrect\nScore: 0/100\nBrief explanation: 细胞的主要能量货币是 ATP，而非蛋白质。\nReference answer: B) ATP'}}),{times:1});
    await page.locator('.answer-input').fill('蛋白质');
    await page.locator('.submit-btn').click();
    await page.locator('.grade-result').getByText('批改结果：错误').waitFor();
    assert.deepEqual(await page.locator('.feedback-line').allTextContents(),
      ['批改结果：错误','得分：0/100','简要解析：细胞的主要能量货币是 ATP，而非蛋白质。','参考答案：B) ATP']);
    assert.equal(await page.evaluate(()=>gradeForQuestion(0).score),0);
    await page.locator('.grade-result').screenshot({path:path.join(out,'grading-zh.png')});
    banks=[{...original,id:'long-practice',title:'基础概念练习与常见问题复习'.repeat(3),
      questions:Array.from({length:50},(_,i)=>'Q'+(i+1)+' [short_answer]\nExplain this topic.'),
      progress:{},version:0}];
    await page.setViewportSize({width:390,height:844});
    await page.reload(); await page.locator('.bank-open-btn').click();
    await page.locator('.practice-numbers button').last().click();
    assert.equal(await page.locator('.practice-numbers [aria-current]').textContent(),'50');
    assert.equal(await page.locator('#exam-next-btn').isDisabled(),true);
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.screenshot({path:path.join(out,'workspace-mobile.png'),fullPage:true});
    await page.locator('#lang-toggle-btn').click();
    await page.waitForFunction(()=>document.documentElement.lang === 'en');
    for (const width of [390,320,768]) {
      await page.setViewportSize({width,height:844});
      await page.locator('#exam-prev-btn').click();
      await page.locator('#exam-next-btn').click();
      const metrics=await page.evaluate(()=>{
        const rect=document.querySelector('.practice-numbers [aria-current]').getBoundingClientRect();
        return {left:rect.left,right:rect.right,scrollWidth:document.documentElement.scrollWidth,
          tools:[...document.querySelectorAll('.feedback-action-buttons button')].map(b=>
              [b.scrollWidth-b.clientWidth,b.scrollHeight-b.clientHeight])};
      });
      assert.ok(metrics.left>=0 && metrics.right<=width && metrics.scrollWidth<=width &&
        metrics.tools.every(([x,y])=>x<=1 && y<=1),'Layout at '+width+'px '+JSON.stringify(metrics));
    }
    assert.deepEqual(errors, []);
    console.log('PASS: create/upload/template/save/reload/answers/grading/navigation/mobile/capacity warnings/i18n; bouncing generation overlay, success/failure cleanup, modal/input locks, dark/mobile/reduced motion; no browser errors');
  } finally {releaseGeneration?.(); await browser.close(); server.close(); }
})().catch(err => { console.error(err); server.close(); process.exitCode = 1; });
