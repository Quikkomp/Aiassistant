// Personal practice only. Grading, eligibility and scheduling are owned by the server.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const view = $('review-view'), nav = $('nav-review'), shortcut = $('practice-review-btn');
  const tr = (cn, en) => currentLang === 'zh' ? cn : en;
  const base = '/api/practice/review';
  const path = item => base + '/' + item.round_id + '/' + item.index;
  const raw = item => window.mathUI.questionText(item.question);
  const count = n => tr(n + ' 题', String(n));
  const causes = {
    concept:['概念混淆','Concept'], method:['方法不当','Method'], calculation:['计算失误','Calculation'],
    reading:['审题偏差','Interpretation'], expression:['表达不完整','Expression'], unknown:['待确认','Unclassified']
  };
  const cause = id => tr(...causes[id]);
  const gradeName = id => tr(...({wrong:['错误','Incorrect'],partial:['部分正确','Partial'],correct:['正确','Correct']})[id]);
  const date = (time, full=false) => new Date(time*1000).toLocaleString(tr('zh-CN','en-GB'),
    {month:'short', day:'numeric', ...(full ? {hour:'2-digit',minute:'2-digit'} : {})});
  const fresh = () => ({tab:'all', bank:'', query:'', axis:'', filter:null, limit:20});
  let data, filters, session, controller, loaded;
  const iconPaths = {
    arrow:'M4 12h16m-7-7 7 7-7 7', back:'M20 12H4m7 7-7-7 7-7',
    down:'m6 9 6 6 6-6', search:'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
    clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
    check:'m5 12 4 4 10-10', close:'m6 6 12 12M6 18 18 6',
    target:'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5m0 5 8-8m-3 0v3h3',
    chart:'M3 12a9 9 0 0 0 18 1h-10V3a9 9 0 0 0-8 9ZM15 3v6h6a8 8 0 0 0-6-6Z',
    lap:'M4 11a8 8 0 1 1 1 5m-1-5 5-1m-5 1-1-5', book:'M4 18a2 2 0 0 1 2-2h14V3H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14M8 7h8m-8 4h5'
  };
  function el(tag, cls, ...children) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.append(...children);
    return node;
  }
  const box = (cls,...children) => el('div',cls,...children);
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const line = document.createElementNS(svg.namespaceURI,'path');
    line.setAttribute('d',iconPaths[name]);
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    svg.append(line);
    return svg;
  }
  function math(cls,text) {
    const block = box(cls);
    window.mathUI.setText(block,text);
    return block;
  }
  function button(cls, action, ...children) {
    const node = el('button',cls,...children);
    node.type='button';
    node.addEventListener('click',action);
    return node;
  }
  function select(label, options, value, change) {
    const node = el('select','rv-field');
    node.setAttribute('aria-label',label);
    for (const [v,s] of options) node.add(new Option(s,v));
    node.value=value;
    node.addEventListener('change',()=>change(node.value));
    return node;
  }
  function message(text) {
    const msg = box('rv-message', text);
    msg.setAttribute('role','status');
    return msg;
  }
  function heading(text) {
    const title = el('h1','',text);
    title.id='rv-heading';
    return title;
  }
  async function request(url, body) {
    const signal=controller.signal;
    const res = await fetch(url,{signal,cache:'no-store',...(body ? {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    } : {})});
    const result = await res.json();
    if (!result.ok || !res.ok) throw Object.assign(new Error(result.msg), {status:res.status});
    return result;
  }
  function leave() {
    controller?.abort();
    controller = data = session = filters = null;
    view.hidden=true;
    view.replaceChildren();
    nav.classList.remove('active');
    nav.removeAttribute('aria-current');
  }
  async function load() {
    controller?.abort();
    controller = new AbortController();
    const signal=controller.signal;
    session = data = null;
    view.replaceChildren(message(tr('正在读取练习记录…','Loading practice history…')));
    window.scrollTo(0,0);
    try {
      const response = await request(base);
      if (signal.aborted) return;
      data=response; loaded=Date.now();
      dashboard();
    } catch (err) {
      if (!signal.aborted) view.replaceChildren(message(tr('暂时无法读取错题。','Unable to load review.')),
        button('rv-secondary',load,tr('重试','Retry')));
    }
  }
  function enter(bank='') {
    window.bankUI.leave(); window.examUI.leave(); window.groupUI.leave(); window.templateUI.leave();
    $('bank-library-view').hidden=$('bank-practice-view').hidden=true;
    for (const b of document.querySelectorAll('.bank-navigation button')) {
      b.classList.toggle('active',b===nav);
      b.removeAttribute('aria-current');
    }
    nav.setAttribute('aria-current','page');
    view.hidden=false;
    filters = {...fresh(), bank};
    load();
  }
  function translated() {
    nav.querySelector('span').textContent=tr('错题回顾','Review');
    shortcut.textContent=tr('本组错题','Review set');
    if (!view.hidden && data) session ? practice() : dashboard();
  }
  nav.addEventListener('click',()=>enter());
  shortcut.addEventListener('click',()=>enter(window.bankUI.activeID));
  window.reviewUI = {leave,translate:translated};
  translated();

  const now = () => data.now+(Date.now()-loaded)/1000;
  const due = row => row.due_at !== null && row.due_at <= now();
  const active = row => row.due_at !== null;
  const scoped = () => data.items.filter(row=>!filters.bank || row.bank_id===filters.bank);
  const tabs = () => [
    ['all',tr('全部错题','All'),()=>true], ['due',tr('待复习','Due'),due],
    ['repeat',tr('反复失分','Repeated'),row=>row.misses>1], ['partial',tr('部分正确','Partial'),row=>row.verdict==='partial'],
    ['done',tr('已巩固','Mastered'),row=>!active(row)]
  ];
  function filtered() {
    const f=filters.filter, test=tabs().find(t=>t[0]===filters.tab)[2];
    const q=filters.query.trim().toLowerCase();
    return scoped().filter(row=>test(row) && (!f || (active(row)&&row[f.axis]===f.key)) &&
      [raw(row),row.bank,row.topic,cause(row.cause)].some(s=>s.toLowerCase().includes(q)));
  }
  function breakdown(rows,axis) {
    const entries=new Map();
    for(const row of rows) {
      const key=row[axis];
      if(!entries.has(key)) entries.set(key,{key,total:0,label:axis==='cause'?cause(key):
        axis==='bank_id'?row.bank:key||tr('未标注知识点','Untagged')});
      entries.get(key).total++;
    }
    return [...entries.values()].sort((a,b)=>b.total-a.total);
  }
  function groupButton(cls,axis,entry,...children) {
    const selected=filters.filter?.axis===axis && filters.filter.key===entry.key;
    const node=button(cls,()=>{
      filters.filter=selected?null:{axis,key:entry.key,label:entry.label};
      filters.tab='all'; filters.query=''; filters.limit=20;
      dashboard();
      $('rv-list').scrollIntoView({block:'nearest'});
    },...children);
    node.setAttribute('aria-pressed',String(selected));
    node.title=entry.label;
    return node;
  }
  function topics(rows) {
    const axis=filters.axis || (rows.some(r=>r.topic)?'topic':'bank_id');
    const switcher=select(tr('分析维度','Group by'),[['topic',tr('知识点','Topic')],['bank_id',tr('题库','Set')]],axis,val=>{
      filters.axis=val; filters.filter=null; dashboard();
    });
    const card=box('rv-card rv-weak',box('rv-line',el('h2','',icon('target'),tr('薄弱点','Focus areas')),switcher));
    const bars=box('rv-bars'), groups=breakdown(rows,axis);
    for(const entry of groups) {
      const bar=el('i');
      bar.style.width=(entry.total/groups[0].total*100)+'%';
      bars.append(groupButton('rv-bar',axis,entry,el('span','rv-clip',entry.label),box('rv-track',bar),el('b','',count(entry.total))));
    }
    card.append(bars);
    return card;
  }
  function distribution(rows) {
    const card=box('rv-card',el('h2','',icon('chart'),tr('错因分布','Error patterns')));
    const legend=box('rv-legend'),stops=[];
    let offset=0;
    for(const entry of breakdown(rows,'cause')) {
      const color='var(--'+entry.key+')', end=offset+entry.total/rows.length*100;
      stops.push(color+' '+offset+'% '+end+'%');
      offset=end;
      const dot=el('i'); dot.style.background=color;
      legend.append(groupButton('rv-key','cause',entry,dot,entry.label,el('b','',String(entry.total))));
    }
    const donut=box('rv-donut',box('',el('b','',String(rows.length)),tr('待巩固','Active')));
    donut.style.background='conic-gradient('+stops.join(',')+')';
    card.append(box('rv-chart',donut,legend));
    return card;
  }
  function plan(rows) {
    const ready=rows.filter(due), next=rows.find(r=>!due(r));
    const start=button('rv-start',()=>begin(ready.length?ready:rows),ready.length?
      tr('开始复练','Start review'):tr('提前复练','Review early'),icon('arrow'));
    const note=ready.length?tr('优先复练多次失分的题目','Repeated misses come first'):
      tr('下次复习 · ','Next review · ')+date(next.due_at,true);
    return box('rv-card rv-plan',el('h2','',icon('clock'),tr('当前待复习','Due now')),
      box('rv-big',el('strong','',String(ready.length)),tr('题','questions')),
      el('p','',note),start);
  }
  function dashboard() {
    const banks=new Map(data.items.map(row=>[row.bank_id,row.bank]));
    if(filters.bank && !banks.has(filters.bank)) banks.set(filters.bank,$('active-bank-title').textContent||tr('当前题组','Current set'));
    const choose=select(tr('选择题库','Select set'),[['',tr('全部题库','All sets')],...banks],filters.bank,val=>{
      filters={...fresh(),bank:val}; dashboard();
    });
    const rows=scoped(), pending=rows.filter(active);
    const head=box('rv-line rv-heading',box('',heading(tr('错题回顾','Mistake review')),
      el('p','',tr('个人练习 · '+rows.length+' 道错题 · 已巩固 '+(rows.length-pending.length)+' 道',
        rows.length+' questions from personal practice · '+(rows.length-pending.length)+' mastered'))),choose);
    view.replaceChildren(head);
    if (!rows.length) {
      const nothing=box('rv-card rv-empty',icon('book'),el('h2','',tr('这里还没有错题','No mistakes here yet')),
        el('p','',tr('个人练习中答错或部分正确的题目，会在批改后自动收录。','Incorrect and partially correct practice answers will appear here after grading.')),
        button('rv-primary',()=>$('nav-practice').click(),tr('去练习','Go to practice'),icon('arrow')));
      view.append(nothing);
      return;
    }
    if (pending.length) {
      view.append(box('rv-insights',plan(pending),topics(pending),distribution(pending)));
    } else {
      view.append(box('rv-card rv-cleared',icon('check'),tr('这组错题已全部巩固，可以随时回看作答记录。','All mastered. Your answer history is still available.')));
    }
    const intervals=data.intervals.join(tr('、',', '));
    const rules=el('details','rv-rules',el('summary','',tr('复习安排与统计说明','Schedule and method')),
      el('p','',tr('薄弱点和错因按待巩固的题数统计，每题只计一次。知识点和错因由 AI 建议，可在详情中修正。反复失分指同一题至少两次未得满分。',
        'Charts count each unmastered question once. Edit suggested topics and causes in the details. Repeated means at least two scores below 100.')),
      el('p','',tr('首次答对后依次间隔 '+intervals+' 天复练。按期连续答对后标记为已巩固。提前答对不跳级，再次失分重新开始。复练不改动原成绩。',
        'After a correct answer, revisit at intervals of '+intervals+' days. Pass each due review for mastery. Early success keeps the schedule, any miss resets it. Original grades stay unchanged.')));
    view.append(box('rv-line rv-caption',el('span','',pending.length?
      tr('点击知识点或错因，筛选待巩固的题目','Select a chart entry to filter active questions'):''),rules));
    const list=box('rv-card rv-list');
    list.id='rv-list';
    const controls=box('rv-line rv-controls'), bar=box('rv-tabs');
    for(const [id,label,test] of tabs()) {
      const tab=button('rv-tab',()=>{
        filters.tab=id; filters.limit=20; filters.filter=null; dashboard();
      },label,el('small','',String(rows.filter(test).length)));
      tab.setAttribute('aria-pressed',String(filters.tab===id));
      bar.append(tab);
    }
    const input=el('input');
    input.type='search'; input.placeholder=tr('搜索题目或知识点','Search questions or topics');
    input.setAttribute('aria-label',input.placeholder);
    input.value=filters.query;
    input.oninput=()=>{filters.query=input.value; filters.limit=20; renderRows();};
    controls.append(bar,el('label','rv-search',icon('search'),input));
    list.append(controls);
    const results=box('rv-results');
    results.id='rv-results';
    list.append(results);
    view.append(list);
    renderRows();
  }
  function renderRows() {
    const results=$('rv-results'), rows=filtered();
    results.replaceChildren();
    if(filters.filter || filters.query || filters.tab!=='all') {
      const crumb=box('rv-selection',el('span','rv-clip',filters.filter?.label||tr('筛选结果','Filtered'), ' · ',count(rows.length)),
        button('rv-link',()=>{filters={...fresh(),bank:filters.bank};dashboard();},tr('重置','Reset'),icon('close')));
      if(rows.length) crumb.append(button('rv-secondary',()=>begin(rows),tr('复练筛选结果','Review selection'),icon('arrow')));
      results.append(crumb);
    }
    if(!rows.length) {
      results.append(message(tr('没有符合条件的错题','No matching questions')));
      return;
    }
    const headings=[tr('题目与来源','Question and set'),tr('知识点与错因','Topic and cause'),
      tr('最近得分','Latest score'),tr('复习状态','Schedule'),tr('操作','Actions')];
    results.append(box('rv-grid rv-columns',...headings.map(h=>el('span','',h))));
    for(const row of rows.slice(0,filters.limit)) results.append(questionRow(row));
    if(rows.length>filters.limit) results.append(button('rv-more',()=>{
      filters.limit+=20; renderRows();
    },tr('显示更多','Show more'),icon('down')));
  }
  function questionRow(row) {
    const item=el('article','rv-item');
    const stem=raw(row).split(/\n\s*A\s*[).:：、]/i)[0];
    const source=box('rv-source',el('span','rv-clip',row.bank),tr('第 '+(row.index+1)+' 题','Q'+(row.index+1)));
    const meta=box('rv-meta',el('span','rv-clip',row.topic||tr('未标注','Untagged')),el('small','',cause(row.cause)));
    const marks=box('rv-marks');
    for(const value of row.recent) {
      const dot=el('i',value===100?'correct':value>0?'partial':'wrong');
      dot.title=String(value); marks.append(dot);
    }
    marks.setAttribute('aria-label',tr('最近得分 ','Recent scores ')+row.recent.join(' / '));
    const score=box('rv-grade',el('b',row.verdict,row.score+' · '+gradeName(row.verdict)),marks);
    const state=box('rv-state',el('span','',!active(row)?tr('已巩固','Mastered'):due(row)?tr('待复习','Due now'):
      date(row.due_at)+tr(' 复习','')),el('small','',tr('累计失分 '+row.misses+' 次',row.misses+' missed')));
    const open=button('rv-question',toggle,math('rv-stem',stem),source);
    const more=button('rv-more-toggle',toggle,icon('down'));
    more.setAttribute('aria-label',tr('作答详情','Answer details'));
    const actions=box('rv-actions',button('rv-secondary',()=>begin([row]),icon('lap'),tr('复练','Retry')),more);
    const content=box('rv-detail');
    const grid=box('rv-grid',open,meta,score,state,actions);
    item.append(grid,content);
    function expanded(value) {
      for (const btn of [open,more]) btn.setAttribute('aria-expanded',String(value));
      content.hidden=!value;
    }
    expanded(false);
    async function toggle() {
      expanded(content.hidden);
      if(content.hidden) {
        content.replaceChildren();
        return;
      }
      const spinner=message(tr('正在读取作答…','Loading answers…'));
      content.replaceChildren(spinner);
      try {
        const answer=await request(path(row));
        if(spinner.isConnected) renderDetail(content,row,answer);
      } catch {
        if(spinner.isConnected) content.replaceChildren(message(tr('读取失败，请收起后重试。','Could not load. Close and try again.')));
      }
    }
    return item;
  }
  function explanation(g) {
    const pair=box('rv-pair');
    for(const [title,text] of [[tr('你的答案','Your answer'),g.answer],[tr('参考答案','Reference answer'),g.reference_answer]]) {
      pair.append(box('',el('h4','',title),math('rv-answer',text)));
    }
    const body=box('rv-explain',pair,el('h4','',tr('批改解析','Explanation')),math('rv-answer',g.explanation));
    if(g.hint) body.append(el('h4','',tr('下一步建议','Next step')),math('rv-answer',g.hint));
    return body;
  }
  function schedule(row) {
    const steps = [tr('订正','Correction'),...data.intervals.map(d=>tr('间隔 '+d+' 天','+'+d+'d'))];
    const timeline=box('rv-timeline');
    steps.forEach((label,i)=>{
      const passed=i<row.stage;
      timeline.append(box(passed?'rv-passed':i===row.stage?'rv-current':'',
        el('span','',passed?icon('check'):String(i+1)),label));
    });
    const status=!active(row)?tr('已完成全部间隔复习','All intervals complete'):
      due(row)?tr('待复习 · 可再次作答','Due for another attempt'):tr('下次复习 · ','Next review · ')+date(row.due_at,true);
    return box('rv-schedule',box('rv-line',el('b','',tr('巩固进度','Retention')),el('small','',status)),timeline);
  }
  function renderDetail(content,row,{history,notes}) {
    const feedback=box('rv-log',math('rv-full',raw(row)));
    const historyPicker=select(tr('切换作答','Select attempt'),history.map((g,i)=>[String(i),
      (g.source==='review'?tr('复练','Review'):tr('练习','Practice'))+' · '+date(g.at,true)+' · '+g.score+'/100']),
      '0',i=>result.replaceChildren(explanation(history[i])));
    const result=box('',explanation(history[0]));
    feedback.append(box('rv-line',el('h3','',tr('作答记录','Answer history')),historyPicker),result);
    if(row.attempts>history.length) feedback.append(el('small','',tr('仅显示最近 10 次记录','Showing the last 10 attempts')));
    const editor=box('rv-editor',el('h3','',tr('我的复盘','My reflections')));
    const topic=el('input','rv-field'), note=el('textarea','rv-field');
    topic.maxLength=48; topic.value=notes.topic; topic.placeholder=row.auto_topic||tr('填写知识点','Topic name');
    note.value=notes.note; note.rows=3; note.maxLength=600;
    note.placeholder=tr('哪一步出了错？下次先检查什么？','Where did you go wrong? What will you check next time?');
    const reason=select(tr('错因','Cause'),[['',tr('自动 · ','Auto · ')+cause(row.auto_cause)],
      ...Object.keys(causes).map(id=>[id,cause(id)])],notes.cause,()=>{});
    const status=message('');
    const save=button('rv-secondary',async()=>{
      save.disabled=true;
      const body={topic:topic.value.trim(),cause:reason.value,note:note.value.trim()};
      const signal=controller.signal;
      try {
        await request(path(row)+'/notes',body);
        if(signal.aborted) return;
        const y=window.scrollY;
        row.topic=body.topic||row.auto_topic;row.cause=body.cause||row.auto_cause;
        if(!content.isConnected) return;
        dashboard();
        const notice=message(tr('复盘已保存，统计已更新。','Reflection saved. Charts updated.'));
        $('rv-list').prepend(notice);
        window.scrollTo(0,y);
        setTimeout(()=>notice.remove(),3000);
      } catch {
        if(!signal.aborted) status.textContent=tr('保存失败，请重试。','Save failed. Try again.');
      } finally {save.disabled=false;}
    },icon('check'),tr('保存复盘','Save reflection'));
    editor.append(el('label','',tr('知识点','Topic'),topic),el('label','',tr('错因','Cause'),reason),
      el('label','',tr('纠错笔记','Note'),note),save,status);
    feedback.append(schedule(row));
    content.replaceChildren(feedback,editor);
  }

  function begin(queue) {
    session={queue,index:0,answers:[],value:'',busy:false};
    practice();
    window.scrollTo(0,0);
  }
  function practice() {
    const s=session, total=s.queue.length;
    const back=button('rv-link',load,icon('back'),tr('返回错题回顾','Back to review'));
    const container=box('rv-practice',back);
    view.replaceChildren(container);
    if(s.index===total) {
      const improved=s.answers.filter((g,i)=>g.score>s.queue[i].score).length;
      const missed=s.queue.filter((_,i)=>s.answers[i].score<100);
      const done=box('rv-card rv-empty',icon('check'),heading(tr('本轮复练完成','Review complete')),
        el('p','',tr('共 '+total+' 题，答对 '+(total-missed.length)+' 题，较上次提高 '+improved+' 题。',
          total+' reviewed · '+(total-missed.length)+' correct · '+improved+' improved')));
      if(missed.length) done.append(button('rv-primary',async e=>{
        const btn=e.currentTarget, signal=controller.signal;
        btn.disabled=true;
        try {
          const fresh=await request(base);
          if(signal.aborted||session!==s) return;
          const ids=new Set(missed.map(path)), retry=fresh.items.filter(r=>ids.has(path(r))&&r.score<100);
          if(retry.length) begin(retry); else load();
        } catch {
          btn.disabled=false; done.append(message(tr('获取最新记录失败，请重试。','Unable to refresh. Try again.')));
        }
      },tr('再练未答对的题','Retry missed questions'),icon('arrow')));
      done.append(button('rv-secondary',load,tr('查看最新统计','See updated charts')));
      container.append(done);
      return;
    }
    const row=s.queue[s.index], grade=s.answers[s.index];
    const body=box('rv-card rv-task');
    const progress=el('progress');progress.max=total;progress.value=s.answers.length;
    progress.setAttribute('aria-label',tr('已复练题数','Reviewed questions'));
    container.append(box('rv-line',heading(tr('错题复练','Retrieval practice')),el('b','',(s.index+1)+' / '+total)),progress,body);
    body.append(el('small','rv-clip',row.bank+' · '+tr('第 '+(row.index+1)+' 题','Q'+(row.index+1))));
    if(grade) {
      const next=button('rv-primary',()=>{
        s.index++;s.value=''; practice();window.scrollTo(0,0);
      },s.index+1<total?tr('下一题','Next'):tr('完成复练','Finish'),icon('arrow'));
      const delta=grade.score-row.score;
      const change=tr('上次 ','Previous ')+row.score+' → '+grade.score+(delta>0?'  (+'+Number(delta.toFixed(2))+')':'');
      body.append(math('rv-full',raw(row)),box('rv-line',el('h2',grade.verdict,gradeName(grade.verdict)),el('b','',change)),
        explanation({...grade,answer:s.value}),schedule(grade),next);
      next.focus({preventScroll:true});
      return;
    }
    const prompt=raw(row), options=[...prompt.matchAll(/^\s*([A-D])\s*[).:：、]\s*(.+)$/gmi)];
    const submit=button('rv-primary',submitAnswer,tr('提交复练','Submit answer'),icon('arrow'));
    const status=message('');
    const inputs=el('fieldset','rv-inputs');
    inputs.disabled=s.busy;
    if(options.length>=2 && /\[multiple_choice\]/i.test(row.question)) {
      const rest=prompt.replace(/^\s*[A-D]\s*[).:：、]\s*.+$/gmi,'').trim();
      body.append(math('rv-full',rest));
      for(const [,letter,text] of options) {
        const radio=el('input'); radio.type='radio';radio.name='review-choice';radio.value=letter;
        radio.checked=letter===s.value;radio.onchange=()=>{s.value=letter;submit.disabled=false;};
        inputs.append(el('label','rv-option',radio,el('b','',letter),math('',text)));
      }
    } else {
      body.append(math('rv-full',prompt));
      const answer=el('textarea','rv-field');
      answer.rows=5;answer.maxLength=12000;answer.value=s.value;
      answer.placeholder=tr('不看答案，先试着独立作答。','Try solving this from memory.');
      answer.oninput=()=>{s.value=answer.value;submit.disabled=!s.value.trim();};
      inputs.append(el('label','',tr('你的答案','Your answer'),answer));
    }
    submit.disabled=s.busy||!s.value.trim();
    if(s.busy) status.textContent=tr('正在批改…','Grading…');
    body.append(inputs,box('rv-line',submit,el('small','',tr('复练不影响原成绩','Original marks stay unchanged'))),status);
    async function submitAnswer() {
      if(s.busy||!s.value.trim()) return;
      inputs.disabled=submit.disabled=s.busy=true;
      status.textContent=tr('正在批改…','Grading…');
      try {
        const result=await request(path(row)+'/answers',{revision:row.revision,answer:s.value});
        if(session!==s) return;
        s.busy=false;
        s.answers.push({...result.grade, hint:result.hint, stage:result.stage, due_at:result.due_at});
        practice();
      } catch(err) {
        if(session!==s) return;
        s.busy=false;
        practice();
        const msg=view.querySelector('.rv-message');
        msg.textContent=err.status===409?tr('记录已变化或正在批改，请返回回顾页刷新。','Records changed or grading in progress. Return to refresh.'):
          tr('批改失败，请稍后重试。','Grading failed. Please try again.');
      }
    }
  }
})();
