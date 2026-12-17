/* Teacher paper builder. Keep text separate from the immutable section plan and scores. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const view = $('template-view'), nav = $('nav-templates');
  const tr = (zh, en) => currentLang === 'zh' ? zh : en;
  const names = {fill_blank:['填空题','Fill in the blank'],multiple_choice:['选择题','Multiple choice'],short_answer:['简答题','Open response']};
  const samples = [
    {
      name:'春日校园', topic:'春天的校园、拼音、拟人、观察顺序与细节描写',
      questions:[
        '读拼音，写词语。\nqīng chén（　　　　）　huā yuán（　　　　）\nnèn yá（　　　　）　　 wēn nuǎn（　　　　）',
        '把下列词语补充完整。\n春（　）花开　　鸟语花（　）　　万物复（　）',
        '从“钻、落、掠”中选词填空，每个字只用一次。\n小草从土里 ____ 出来，燕子 ____ 过水面，花瓣轻轻 ____ 在石阶上。',
        '“阳光照在教室里，窗户显得格外明亮。”句中“格外”的意思是（　）。\nA. 外面\nB. 特别\nC. 偶尔\nD. 也许',
        '下列句子中，哪一句把事物当作人来写？\nA. 操场上有一排树。\nB. 小树长高了。\nC. 小树向路过的同学招手。\nD. 树冠像一把伞。',
        '下列词语中，书写完全正确的一项是（　）。\nA. 花辨\nB. 蝴碟\nC. 校园\nD. 柳支',
        '把“我打开窗户。清新的空气扑面而来。”连成一句，最恰当的一项是（　）。\nA. 我一打开窗户，清新的空气就扑面而来。\nB. 因为我打开窗户，但是空气扑面而来。\nC. 我虽然打开窗户，所以空气扑面而来。\nD. 我不但打开窗户，才有空气扑面而来。',
        '阅读短文《绿点》，完成练习。\n周一，我在教室窗台的花盆里发现了一个绿点。周三，绿点顶着一顶小土帽，慢慢直起了腰。到了周五，两片小叶子张开了，像一双小手，接住了窗外送来的阳光。\n（1）按时间顺序写出小苗的三次变化。（6分）\n（2）你最喜欢文中哪一句？结合词语说说理由。（9分）',
        '阅读短文《雨后的路》，完成练习。\n放学时，花坛边的小路积了水。小安弯下腰，把几块平整的石头搬来，排成一行。一年级的孩子踩着石头走过去，鞋尖一点也没湿。第二天，小安发现石头旁多了一块小木牌，上面画着一个笑脸。\n（1）小安解决了什么问题？他是怎样做的？（8分）\n（2）猜猜谁画了笑脸，为什么？请结合短文说明。（7分）',
        '校园里有哪一处景物让你感受到了春天？请按一定顺序写写这个地方，抓住颜色、声音或气味的变化，表达自己的感受。题目自拟，写 250 字左右。'
      ]
    },
    {
      name:'秋天的田野', topic:'秋天的田野、词语搭配、比喻、提取信息与叙事',
      questions:[
        '读拼音，写词语。\nfēng shōu（　　　　）　tián yě（　　　　）\nguǒ shí（　　　　）　　 jīn huáng（　　　　）',
        '把下列词语补充完整。\n秋高气（　）　　五谷丰（　）　　层林尽（　）',
        '从“串、片、阵”中选出合适的量词，每个字只用一次。\n一 ____ 葡萄　　一 ____ 稻田　　一 ____ 秋风',
        '“苹果挂满了枝头，果农们忙着采摘。”下列哪个词最适合形容此时的果园？\nA. 冰天雪地\nB. 果实累累\nC. 寸草不生\nD. 烟波浩渺',
        '下列句子中，使用了比喻的一项是（　）。\nA. 稻田一直延伸到山脚。\nB. 树上结了许多柿子。\nC. 秋风吹过了田野。\nD. 柿子像一盏盏小灯笼。',
        '下列哪一组搭配最恰当？\nA. 清脆的鸟鸣\nB. 甜美的石头\nC. 响亮的稻香\nD. 笔直的味道',
        '小华要按时间顺序介绍农场的一天，应该怎样排列？①傍晚装车。②清晨摘果。③中午分装。\nA. ①②③\nB. ③②①\nC. ②③①\nD. ②①③',
        '阅读短文《晒谷场》，完成练习。\n早上，爷爷把稻谷均匀地铺在空地上。午后，他用木耙把谷子翻了个身。天边飘来乌云，我和爷爷赶紧拉起篷布。豆大的雨点敲在篷布上，底下的谷子还是干干的。\n（1）按先后顺序写出爷爷做的三件事。（9分）\n（2）为什么要“赶紧”拉起篷布？（6分）',
        '阅读短文《最后一个苹果》，完成练习。\n树梢上还挂着一个红苹果。小禾搬来凳子，正要伸手，忽然听见两声清脆的鸟鸣。她想起夏天那只忙着捉虫的小鸟，悄悄搬走了凳子。傍晚再去看时，苹果上多了几个小小的缺口。小禾笑了。\n（1）小禾为什么搬走凳子？（7分）\n（2）联系上下文，说说她笑的原因。（8分）',
        '写一次收获的经历，可以是收获果实，也可以是学会一项本领。写清事情的经过，用动作和心情描写表现收获的快乐。题目自拟，写 250 字左右。'
      ]
    }
  ];
  const el = (tag, cls='', value='') => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value) node.textContent = value;
    return node;
  };
  function button(label, action, cls='pt-button') {
    const b = el('button', cls, label);
    b.type = 'button';
    b.onclick = action;
    return b;
  }
  function choice(label, selected, action, cls='pt-choice') {
    const b = button(label, action, cls);
    b.setAttribute('aria-pressed', String(selected));
    return b;
  }
  function field(label, control) {
    const node = el('label','pt-field',label);
    node.append(control);
    return node;
  }
  const flat = p => p.sections.flatMap(s => s.points.map(points => ({...s, points})));
  const gradeName = p => tr(p.grade_name, 'Grade '+p.grade);
  const total = items => items.reduce((n,q)=>n+q.points,0);
  const points = n => n + tr(' 分',' pts');
  const sheets = new Map();
  let plans=[], banks=[], files=[], grade=3, subject='cn', task=null, notice='', error=false;
  const plan = () => plans.find(p=>p.grade===grade && p.subject===subject);
  const key = () => grade+'-'+subject;
  function paper() {
    if (!sheets.has(key())) {
      const p=plan();
      sheets.set(key(), {
        title:tr(p.grade_name+p.name+'综合测试卷',gradeName(p)+' '+p.english+' test'),
        topic:'', docs:[], bank:'', useBank:false, sample:null, edited:false,
        values:flat(p).map(()=>'')
      });
    }
    return sheets.get(key());
  }
  function message(value='',failed=false) {
    notice=value; error=failed;
    const node=$('pt-notice');
    if(node){node.textContent=value;node.hidden=!value;node.classList.toggle('pt-error',failed);}
  }
  async function request(url, signal, data) {
    const res=await fetch(url,{signal,...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
    const json=await res.json().catch(()=>null);
    if (!res.ok || !json?.ok) throw new Error(json?.msg || tr('请求失败，请稍后重试。','Request failed. Try again.'));
    return json;
  }
  async function run(work, status) {
    if (task) return;
    const controller=task=new AbortController();
    view.setAttribute('aria-busy','true');
    message(status);
    for(const node of view.querySelectorAll('button,input,textarea,select')) node.disabled=true;
    try {await work(controller.signal);}
    catch(ex) {
      if (!controller.signal.aborted) message(ex.message,true);
    } finally {
      if (controller===task) {
        task=null; view.removeAttribute('aria-busy'); render();
      }
    }
  }
  function leave() {
    task?.abort(); task=null;
    view.querySelector('dialog')?.close();
    view.removeAttribute('aria-busy');
    view.hidden=true;
    nav.classList.remove('active');nav.removeAttribute('aria-current');
  }
  function enter() {
    if (!window.roleUI.isTeacher() || task) return;
    window.bankUI.leave();window.examUI.leave();window.groupUI.leave();
    window.reviewUI?.leave();
    $('bank-library-view').hidden=true; $('bank-practice-view').hidden=true;
    for(const b of document.querySelectorAll('.bank-navigation button')) {
      b.classList.toggle('active',b===nav);b.removeAttribute('aria-current');
    }
    nav.setAttribute('aria-current','page');
    screen='gallery';view.hidden=false;
    window.scrollTo(0,0);
    message();render();
    run(async signal=>{
      const [catalog,sets]=await Promise.all([request('/api/paper_templates',signal),request('/api/question_sets',signal)]);
      if (signal.aborted) return;
      plans=catalog.templates;files=catalog.files;banks=sets.banks;
      for(const sheet of sheets.values()){
        sheet.docs=sheet.docs.filter(doc=>files.includes(doc));
        if (!banks.some(bank=>bank.id===sheet.bank)) {sheet.bank='';sheet.useBank=false;}
      }
      message();
    },tr('正在读取模板和题库…','Loading templates and question sets…'));
  }
  const defaultFilters=()=>({stage:0,grade:'',subject:'',region:'',query:''});
  let screen='gallery', filters=defaultFilters(), galleryY=0;
  const stage=g=>g<=6?1:g<=9?7:10;
  const titleFor=p=>gradeName(p)+tr(p.name,' '+p.english);
  const place=p=>p.source.region+' · '+p.source.city;
  const summaryFor=p=>flat(p).length+tr(' 题',' questions')+'  ·  '+points(p.total)+'  ·  '+p.minutes+tr(' 分钟',' min');
  const sectionNo=i=>tr('一二三四五六七八九十'[i]+'、',(i+1)+'. ');
  function navigate(next,p=plan()) {
    if(screen==='gallery')galleryY=window.scrollY;
    grade=p.grade;subject=p.subject;screen=next;
    message();render();
    window.scrollTo({top:next==='gallery'?galleryY:0,behavior:'instant'});
    const target=next==='gallery'?view.querySelector('[data-paper="'+key()+'"]'):$('pt-heading');
    target?.focus({preventScroll:true});
  }
  function cardFor(p) {
    const card=button('',()=>navigate('preview',p),'pt-card pt-'+p.subject);
    card.dataset.paper=p.grade+'-'+p.subject;
    const image=el('span','pt-cover'), page=el('span','pt-mini');
    image.setAttribute('aria-hidden','true');
    page.append(el('strong','',titleFor(p)+tr('试卷',' test')),el('small','',tr('班级 ______  姓名 ______  得分 ____','Class ___   Name ____   Score ___')));
    p.sections.slice(0,4).forEach((s,i)=>{
      const row=el('span','pt-mini-section',sectionNo(i)+tr(s.name,s.english));
      row.append(el('em','',points(s.points.reduce((sum,v)=>sum+v,0))));
      page.append(row,el('span','pt-rule pt-'+s.type));
    });
    image.append(page);
    const copy=el('span','pt-description');
    const label=el('span','pt-card-heading');
    label.append(el('strong','',titleFor(p)),el('span','pt-region',place(p)));
    copy.append(label,el('span','pt-session',p.source.session));
    const meta=el('span','pt-card-footer',summaryFor(p));
    meta.append(el('b','',sheets.has(card.dataset.paper)?tr('继续 →','Resume →'):tr('预览 →','Preview →')));
    copy.append(meta);
    card.append(image,copy);
    return card;
  }
  function gallery(head) {
    const search=el('input');search.type='search';search.value=filters.query;
    search.placeholder=tr('搜索地区、年份或知识点','Search location, year or topic');
    search.setAttribute('aria-label',search.placeholder);
    const bar=el('div','pt-filters'), stages=el('div','pt-stages');
    const count=el('span','pt-count');count.setAttribute('role','status');
    const grid=el('div','pt-grid');
    const clear=button(tr('清除筛选','Reset filters'),()=>{filters=defaultFilters();render();},'pt-link');
    function draw() {
      const terms=filters.query.toLowerCase().trim().split(/\s+/);
      const shown=plans.filter(p=>{
        if(filters.stage && stage(p.grade)!==filters.stage)return false;
        if(filters.grade && p.grade!==Number(filters.grade))return false;
        if(filters.subject && p.subject!==filters.subject)return false;
        if(filters.region && p.source.region!==filters.region)return false;
        const source=p.source;
        const words=[p.grade_name+p.name,'Grade '+p.grade+' '+p.english,p.focus,source.region+source.city,source.session,source.outline,
          ...p.sections.map(s=>s.name+' '+s.english)].join(' ').toLowerCase();
        return terms.every(term=>words.includes(term));
      });
      count.textContent=tr(shown.length+' 套',shown.length+' papers');
      clear.hidden=!Object.values(filters).some(Boolean);
      grid.replaceChildren(...shown.map(cardFor));
      if(!shown.length)grid.append(el('p','pt-no-results',tr('没有符合条件的试卷，试试其他年级或地区。','No matches. Try another grade or region.')));
    }
    search.oninput=()=>{filters.query=search.value;draw();};
    head.append(count,search);
    for(const [first,label] of [[0,tr('全部','All')],[1,tr('小学','Primary')],[7,tr('初中','Middle')],[10,tr('高中','High')]]) {
      stages.append(choice(label,filters.stage===first,()=>{
        filters.stage=first;filters.grade='';render();
        view.querySelector('.pt-stages [aria-pressed=true]').focus({preventScroll:true});
      }));
    }
    bar.append(stages);
    function select(name,label,options) {
      const menu=el('select');menu.setAttribute('aria-label',label);
      menu.append(new Option(label,''));
      for(const [value,text] of options)menu.append(new Option(text,value));
      menu.value=filters[name];menu.onchange=()=>{filters[name]=menu.value;draw();};
      bar.append(menu);
    }
    const grades=plans.filter(p=>p.subject==='cn' && (!filters.stage || stage(p.grade)===filters.stage));
    select('grade',tr('全部年级','All grades'),grades.map(p=>[p.grade,gradeName(p)]));
    select('subject',tr('全部学科','All subjects'),plans.filter(p=>p.grade===1).map(p=>[p.subject,tr(p.name,p.english)]));
    select('region',tr('江浙沪','All regions'),[['江苏',tr('江苏','Jiangsu')],['浙江',tr('浙江','Zhejiang')],['上海',tr('上海','Shanghai')]]);
    bar.append(clear);
    view.append(bar,grid);draw();
  }
  function preview(p,head) {
    const {source}=p;
    const layout=el('div','pt-preview pt-'+p.subject);
    const info=el('aside','pt-settings pt-reference');
    const open=el('a','pt-button',tr('查看原卷 ↗','Open original ↗'));
    open.href=source.url;open.target='_blank';open.rel='noopener noreferrer';
    const url=new URL(source.url);
    const pdf=url.pathname.toLowerCase().endsWith('.pdf');
    const start=button(sheets.has(key())?tr('继续组卷','Resume editing'):tr('用此模板组卷','Use this template'),()=>navigate('edit'),'pt-button pt-primary');
    head.append(start);
    info.append(el('span','pt-kicker',tr('参考原卷','Reference paper')),el('h2','',place(p)+' · '+titleFor(p)),
      el('div','pt-session',source.session),el('p','pt-outline',source.outline),open,
      el('p','pt-note',url.hostname+' · '+(pdf?tr('原卷 PDF','Original PDF'):tr('第三方来源，部分页面仅提供预览','External site, previews may be limited'))),
      el('hr'),el('strong','',tr('参考考点','Suggested topics')),el('p','pt-outline',p.focus),
      el('strong','',tr('改编说明','Adaptation')),
      el('p','pt-note',tr('按原卷题型整理，部分小题合并，分值和用时为组卷建议。听力和看图任务用文字呈现，原题与答案不导入。','Question groups, marks and time are adapted. Audio and image tasks use text. No source questions or answers are imported.')));
    const page=el('article','pt-paper pt-overview');
    page.append(el('h2','',titleFor(p)+tr(' · 模板预览',' · Template preview')),
      el('div','pt-meta',summaryFor(p)),el('div','pt-identity',tr('班级 ________　 姓名 ________　 得分 ______','Class ______　 Name ________　 Score ____')));
    let n=0;
    p.sections.forEach((s,i)=>{
      const section=el('div','pt-group');
      const label=el('h3','pt-section',sectionNo(i)+tr(s.name,s.english));
      label.append(el('span','',points(s.points.reduce((sum,v)=>sum+v,0))));
      const range=(n+1)+(s.points.length>1?'–'+(n+s.points.length):'');
      n+=s.points.length;
      const marks=s.points.length>1 && s.points.every(n=>n===s.points[0])
        ? tr('每题 '+points(s.points[0]),points(s.points[0])+' each') : points(s.points.join(' + '));
      section.append(label,el('p','',s.skill),el('small','',tr('第 '+range+' 题','Q'+range)+' · '+tr(...names[s.type])+' · '+marks));
      page.append(section);
    });
    layout.append(info,page);
    view.append(layout);
  }
  function replace(indices,values) {
    const sheet=paper();
    indices.forEach((i,n)=>sheet.values[i]=values[n]);
    sheet.edited=true;sheet.sample=null;
    message();render();
  }
  function confirmReplace(indices) {
    return !indices.some(i=>paper().values[i]) || confirm(tr('将替换所选位置的题目，继续吗？','Replace the current questions in these positions?'));
  }
  function payload() {
    return {grade,subject,selected_docs:paper().docs};
  }
  function generate(indices) {
    const sheet=paper();
    const bank_id=sheet.useBank && sheet.bank ? sheet.bank : null;
    if (!sheet.topic.trim() && !sheet.docs.length && !bank_id) {
      message(tr('请填写知识点、勾选资料或选择题组作为考点来源。','Enter a topic or select materials or a question set.'),true);$('pt-topic').focus();return;
    }
    if(!confirmReplace(indices)) return;
    const data={...payload(),topic:sheet.topic.trim(),bank_id};
    const slots=flat(plan()), replacing=indices.some(i=>sheet.values[i]);
    run(async signal=>{
      // Bound each model response. A reading or writing task needs more room than a blank.
      const generated=[];
      while(generated.length<indices.length){
        const batch=[];
        let budget=8;
        for(const i of indices.slice(generated.length)){
          const cost=slots[i].type==='short_answer'?3:1;
          if(cost>budget)break;
          batch.push(i);budget-=cost;
        }
        message(tr('正在出题并核验','Generating and reviewing')+' · '+generated.length+' / '+indices.length);
        const result=await request('/api/paper_templates/generate',signal,{
          ...data,indices:batch,previous:generated.map(value=>value.slice(0,240))
        });
        if(signal.aborted)return;
        const values=result.questions;
        if(!Array.isArray(values)||values.length!==batch.length||values.some(v=>typeof v!=='string'||!v.trim()))
          throw new Error(tr('返回题量与模板不符，请重试。','Unexpected question count. Please retry.'));
        if(new Set([...generated,...values]).size!==generated.length+values.length)
          throw new Error(tr('检测到重复题目，请调整知识点后重试。','Duplicate questions. Adjust the topics and retry.'));
        generated.push(...values);
        // Keep reviewed batches on failure, but never partially overwrite a filled paper.
        if(!replacing){
          batch.forEach((i,n)=>sheet.values[i]=values[n]);
          sheet.edited=true;
        }
      }
      indices.forEach((i,n)=>sheet.values[i]=generated[n]);
      sheet.edited=true;sheet.sample=null;
      message(tr('已生成并核验 '+indices.length+' 道题，请检查卷面。',indices.length+' questions generated and reviewed.'));
    },tr('正在出题并审题，请稍候…','Generating and reviewing questions…'));
  }
  function bankItems() {
    const bank=banks.find(b=>b.id===paper().bank);
    return (bank?.questions||[]).map(q=>({
      type:q.match(/\[(fill_blank|multiple_choice|short_answer)\]/i)?.[1].toLowerCase() || 'short_answer',
      text:window.mathUI.questionText(q).trim()
    }));
  }
  function fillBank() {
    const sheet=paper(), items=bankItems(), indices=[], values=[];
    const used=new Set(sheet.values.filter(Boolean));
    flat(plan()).forEach((slot,i)=>{
      if (sheet.values[i]&&!sheet.sample) return;
      const found=items.find(q=>q.type===slot.type && !used.has(q.text));
      if(found){indices.push(i);values.push(found.text);used.add(found.text);}
    });
    if(!indices.length) return message(tr('没有可填入的同类型新题。可点卷面上的“换题”逐题选择。','No new questions fit. Use Replace on each question.'),true);
    if(sheet.sample){
      if(!confirm(tr('将清除示例题，按题型填入 '+indices.length+' 道题，其他位置留空。继续吗？',
        'Clear the sample and insert '+indices.length+' matching questions, leaving other slots blank?')))return;
      sheet.values.fill('');
      clearSampleTopic();
    }
    replace(indices,values);
    message(tr('已按题型填入 '+indices.length+' 题，请核对考点和分值。','Inserted '+indices.length+' questions by type. Check topics and marks.'));
  }
  function clearSampleTopic() {
    const sheet=paper();
    if(samples.some(s=>s.name===sheet.sample && sheet.topic===s.topic)){
      sheet.topic='';$('pt-topic').value='';$('pt-topic').dispatchEvent(new Event('input'));
    }
  }
  function bankPicker(onChange) {
    const select=el('select');
    select.append(new Option(banks.length?tr('选择已有题组','Select a set'):tr('题库暂无题组','No saved sets'),''));
    for(const bank of banks)select.append(new Option(bank.title,bank.id));
    select.value=paper().bank;
    select.onchange=()=>{paper().bank=select.value;onChange();};
    return select;
  }
  function settings() {
    const sheet=paper(), p=plan();
    const panel=el('aside','pt-settings');
    const title=el('input');title.value=sheet.title;title.maxLength=100;
    title.oninput=()=>{sheet.title=title.value;$('pt-paper-title').textContent=sheet.title;};
    panel.append(el('h2','',tr('组卷设置','Build your paper')),field(tr('试卷名称','Paper title'),title));
    if(key()==='3-cn'){
      const examples=el('div','pt-samples');
      for(const sample of samples)examples.append(choice(sample.name,sample.name===sheet.sample,()=>{
        if(sheet.edited && !confirmReplace(sheet.values.map((_,i)=>i)))return;
        Object.assign(sheet,{topic:sample.topic,values:[...sample.questions],sample:sample.name,edited:false,docs:[],useBank:false});
        message();render();
      }));
      panel.append(el('div','pt-label',tr('原创样卷 · 点击切换','Try an example')),examples);
    }
    const topic=el('textarea');topic.id='pt-topic';topic.rows=3;topic.maxLength=600;topic.value=sheet.topic;
    topic.placeholder=tr('例如：','Example: ')+p.focus;
    const suggest=button(tr('填入参考考点','Use suggested topics'),()=>{
      topic.value=p.focus;topic.dispatchEvent(new Event('input'));topic.focus();
    },'pt-link');
    suggest.hidden=!!sheet.topic.trim();
    topic.oninput=()=>{sheet.topic=topic.value;suggest.hidden=!!sheet.topic.trim();};
    panel.append(field(tr('知识点与出题要求','Topics and instructions'),topic),suggest);
    const materials=el('details','pt-materials');
    const summary=el('summary');
    const update=()=>summary.textContent=tr('知识库资料','Course materials')+'  ('+sheet.docs.length+'/'+files.length+')';
    update();materials.append(summary);
    if(!files.length)materials.append(el('p','pt-note',tr('可在「题库 → 创建题库」中导入文档或网址。','Import a file or URL in Library → Create set.')));
    for(const name of files) {
      const row=el('label'), cb=el('input');cb.type='checkbox';cb.checked=sheet.docs.includes(name);
      cb.onchange=()=>{
        if(cb.checked && sheet.docs.length>=8){cb.checked=false;message(tr('最多选择 8 份资料。','Select up to 8 files.'),true);return;}
        if(cb.checked)clearSampleTopic();
        sheet.docs=cb.checked?[...sheet.docs,name]:sheet.docs.filter(v=>v!==name);update();
      };
      row.append(cb,document.createTextNode(name));materials.append(row);
    }
    const all=sheet.values.map((_,i)=>i), empty=all.filter(i=>!sheet.values[i]);
    const ai=button(empty.length && empty.length<all.length?tr('AI 补齐空题','Generate missing questions'):tr('AI 生成整卷','Generate paper'),
      ()=>generate(empty.length?empty:all),'pt-button pt-primary');
    const fill=button(tr('按题型填入原题','Insert matching questions'),fillBank);
    const use=el('input');use.type='checkbox';use.checked=sheet.useBank;
    use.onchange=()=>{sheet.useBank=use.checked;if(use.checked)clearSampleTopic();};
    const useLabel=el('label','pt-source');
    useLabel.append(use,document.createTextNode(tr('AI 按此题组的考点重新命题','Use topics from this set for AI generation')));
    const updateSource=()=>{
      if(!sheet.bank)use.checked=sheet.useBank=false;
      fill.disabled=!sheet.bank;
      useLabel.hidden=!sheet.bank;
    };
    updateSource();
    panel.append(materials,field(tr('我的题库','My question sets'),bankPicker(updateSource)),useLabel,ai,fill,
      el('p','pt-note',tr('填入原题仅匹配题型，请核对题意。点「换题」可逐题挑选或编辑。','Original questions are matched by type only. Use Replace to pick or edit each question.')));
    if(sheet.values.some(Boolean))panel.append(button(tr('清空卷面','Clear questions'),()=>{
      if(confirmReplace(all))replace(all,all.map(()=>''));
    },'pt-link'));
    return panel;
  }
  function edit(i) {
    const sheet=paper(), slot=flat(plan())[i];
    const dialog=el('dialog','pt-dialog'), header=el('div','pt-row');
    header.append(el('h2','',tr('第 '+(i+1)+' 题','Question '+(i+1))+' · '+tr(...names[slot.type])+' · '+points(slot.points)),
      button(tr('关闭','Close'),()=>dialog.close(),'pt-link'));
    const input=el('textarea');input.rows=8;input.maxLength=16000;input.value=sheet.values[i];
    input.placeholder=slot.type==='multiple_choice'?tr('题干','Question')+'\nA. …\nB. …\nC. …\nD. …':slot.type==='fill_blank'?tr('用 ____ 标出填空位置。','Use ____ to mark a blank.'):tr('请输入完整题目','Enter the full question');
    const options=el('select');
    function refresh(){
      const matches=bankItems().filter(q=>q.type===slot.type && !sheet.values.includes(q.text));
      options.replaceChildren(new Option(matches.length?tr('选择同类型题目','Select a matching question'):tr('暂无同类型新题','No matching questions'),''));
      matches.forEach((q,index)=>options.append(new Option((index+1)+'. '+q.text.slice(0,100),q.text)));
      options.disabled=!matches.length;
      options.onchange=()=>{if(options.value)input.value=options.value;};
    }
    refresh();
    const picker=bankPicker(refresh), actions=el('div','pt-row');
    const confirmEdit=button(tr('应用到试卷','Apply'),()=>{
      if(!input.value.trim()){input.focus();return;}
      dialog.close();replace([i],[input.value.trim()]);
    },'pt-button pt-primary');
    actions.append(button(tr('用当前知识点重出此题','Regenerate question'),()=>{dialog.close();generate([i]);},'pt-link'),confirmEdit);
    dialog.append(header,field(tr('我的题库','My question sets'),picker),field(tr('题库题目','Question'),options),
      field(tr('题目内容','Question text'),input),actions);
    dialog.onclose=()=>{dialog.remove();const main=view.querySelector('.pt-settings select');if(main&&!task&&sheet===sheets.get(key())){main.value=sheet.bank;main.dispatchEvent(new Event('change'));}};
    view.append(dialog);dialog.showModal();
  }
  function documentSheet(p,title,items,editable=false) {
    const page=el('article','pt-paper'), heading=el('h2','',title);
    if(editable)heading.id='pt-paper-title';
    page.append(heading,el('div','pt-meta',tr('建议用时 '+p.minutes+' 分钟　 ·　 满分 '+total(items)+' 分',p.minutes+' min   ·   '+points(total(items)))),
      el('div','pt-identity',tr('学校 __________　 班级 ________　 姓名 ________　 得分 ______','School ________　 Class ______　 Name ________　 Score ____')));
    let i=0;
    p.sections.forEach((sec,n)=>{
      const group=items.slice(i,i+sec.points.length);
      const header=el('h3','pt-section',sectionNo(n)+tr(sec.name,sec.english));
      header.append(el('span','',points(total(group))));
      page.append(header);
      for(const q of group) {
        const index=i++, row=el('div','pt-question');
        const copy=el('div','pt-copy');
        if (q.text) window.mathUI.setText(copy,q.text);
        else copy.append(el('div','pt-empty',tr(sec.skill,sec.english+' · '+tr(...names[sec.type]))));
        row.append(el('b','',i+'.'),copy,el('span','pt-marks',points(q.points)));
        if(editable) row.append(button(q.text?tr('换题','Replace'):tr('填入','Add'),()=>edit(index),'pt-change'));
        if(!editable && q.type==='short_answer'){
          const writing=n===p.sections.length-1 && p.subject==='cn' && p.grade>=3;
          const space=el('div',writing?'pt-writing':'pt-lines');
          const longEnglish=p.subject==='en' && p.grade>=7 && n===p.sections.length-1;
          const count=writing?(p.grade<5?360:p.grade<=6?440:p.grade<=9?675:840):longEnglish?(p.grade>=10?16:11):5;
          if(writing)space.style.setProperty('--pt-cols',p.grade<=6?20:p.grade<=9?25:28);
          for(let cell=0;cell<count;cell++)space.append(el('i'));
          row.append(space);
        }
        page.append(row);
      }
    });
    return page;
  }
  function printPaper(p,title,items) {
    const page=documentSheet(p,title,items);
    page.id='pt-print';
    document.body.append(page);
    try {window.print();} finally {page.remove();}
  }
  function render() {
    if(view.hidden)return;
    const head=el('div','pt-row pt-header'), h1=el('h1','',tr('试卷模板','Paper templates'));
    h1.id='pt-heading';h1.tabIndex=-1;
    const status=el('div','pt-notice');status.id='pt-notice';status.setAttribute('role','status');
    head.append(h1);
    view.replaceChildren(head,status);message(notice,error);
    if(!plans.length) {
      if(error)view.append(button(tr('重新加载','Reload'),enter));
      return;
    }
    if(screen==='gallery') {gallery(head);return;}
    const back=el('div','pt-breadcrumbs');
    back.append(button(tr('← 返回模板库','← All templates'),()=>navigate('gallery'),'pt-link'));
    if(screen==='edit')back.append(button(tr('查看模板与原卷','Template and source'),()=>navigate('preview'),'pt-link'));
    view.prepend(back);
    h1.textContent=screen==='preview'?tr('模板详情','Template details'):titleFor(plan())+tr(' · 组卷',' · Editor');
    if(screen==='preview') {preview(plan(),head);return;}
    const p=plan(), sheet=paper(), items=flat(p).map((q,i)=>({...q,text:sheet.values[i]}));
    const done=items.filter(item=>item.text).length;
    const print=button(tr('打印 / PDF','Print / PDF'),()=>printPaper(p,sheet.title,items));
    const save=button(tr('保存为考试草稿','Save exam draft'),()=>{
      if(!sheet.title.trim()){message(tr('请先填写试卷名称。','Enter a paper title.'),true);return;}
      run(async signal=>{
        const data=await request('/api/paper_templates/drafts',signal,{...payload(),title:sheet.title,questions:sheet.values});
        if(!signal.aborted)window.examUI.editTemplate(data.exam);
      },tr('正在保存考试草稿…','Saving draft…'));
    },'pt-button pt-primary');
    const actions=el('div','pt-actions');
    print.disabled=save.disabled=done!==items.length;
    actions.append(el('span','pt-progress',tr('已填入 ','Filled ')+done+' / '+items.length),print,save);
    head.append(actions);
    const columns=el('div','pt-columns');
    columns.append(settings(),documentSheet(p,sheet.title,items,true));
    view.append(columns);
  }
  window.templateUI={
    leave,
    reset(){leave();sheets.clear();screen='gallery';filters=defaultFilters();galleryY=0;plans=[];banks=[];files=[];grade=3;subject='cn';view.replaceChildren();message();},
    translate(){nav.querySelector('span').textContent=tr('模板','Templates');if(!task)render();},
    printDraft(draft){printPaper(draft.paper_template,draft.title,draft.questions);}
  };
  nav.onclick=enter;
  window.templateUI.translate();
})();
