/* Saved question library and the create/practice workspace. Uses the existing grader. */
(() => {
  const $ = id => document.getElementById(id);
  let banks = [];
  let libraryFilter = "all";
  let activeBank = null;
  let practiceRoundId = null;
  let openEpoch = 0;
  let timer;
  let saveChain = Promise.resolve();
  let resetEpoch = 0;
  let viewAnimation;
  let sourceBusy = false;
  let sourceAbort = null;
  function revealWorkspace(id) {
    viewAnimation?.cancel();
    const view = $(id);
    // Animate only the visible content; navigation and inputs stay usable immediately.
    if (!view?.animate || !view.getClientRects().length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    viewAnimation = view.animate([
      { opacity: 0.55, transform: "translateY(3px)" },
      { opacity: 1, transform: "translateY(0)" },
    ], { duration: 180, easing: "cubic-bezier(.22,.7,.3,1)" });
    viewAnimation.id = "workspace-transition";
  }
  const zh = () => currentLang === "zh";
  const words = {
    library: ["题库", "Question library"], practice: ["练习", "Practice"], profile: ["个人中心", "Profile"],
    capacityHelp: ["最多保存 10 组题目，删除旧题组可释放位置。", "Save up to 10 question sets. Delete an old set to free a slot."],
    librarySubtitle: ["把每一次灵感，变成可以反复练习的题目。", "Turn your ideas into questions you can come back to."],
    create: ["创建题库", "Create set"],
    emptyTitle: ["创建你的第一本题库", "Create your first question set"],
    emptyNote: ["上传课程资料，或描述想练习的内容。", "Upload course materials or describe what you want to practise."],
    allSets: ["全部", "All"], activeSets: ["进行中", "In progress"], finishedSets: ["已完成", "Completed"],
    filterSets: ["按练习进度筛选", "Filter by progress"], search: ["搜索题库名称", "Search by title"],
    noMatches: ["没有符合条件的题库", "No matching question sets"], clearFilters: ["查看全部题库", "Show all sets"],
    back: ["← 返回题库", "← Back to library"], scoreHistory: ["练习成绩记录", "Practice scores"],
    aiCreate: ["AI 智能创建", "Create with AI"], creatorTitle: ["AI 智能创建题库", "Create your next question set"],
    creatorSubtitle: ["告诉我们你想练什么，让学习从一个想法开始。", "Tell us what you want to practise. Start with an idea."],
    bankName: ["题库名称（选填）", "Question set name (optional)"], requirements: ["出题要求", "Question requirements"],
    import: ["导入文档", "Import documents"], settings: ["详细设置", "Detailed settings"],
    importUrl: ["上传 URL", "Upload URL"], urlLabel: ["公开资料链接", "Public material URL"],
    urlSubmit: ["导入到参考资料", "Add to materials"],
    urlHint: ["支持公开网页、文本和 PDF 直链；登录页、网盘分享和仅靠脚本加载的内容可能无法读取。", "Public web pages, text and direct PDF links. Sign-in pages, cloud-share pages and script-only content may not work."],
    settingsHint: ["题型、数量、难度与试卷风格", "Type, count, difficulty and paper style"],
    priorityHint: ["文字中的具体要求优先；未说明的项目使用下方设置。", "Your written requirements take priority. These settings supply any unspecified values."],
    tryPrompt: ["试试这样描述", "Try a prompt"],
    promptBasics: ["基础概念 · 5 道填空", "Basics · 5 blanks"],
    promptChoice: ["知识检测 · 10 道选择", "Knowledge check · 10 MCQs"],
    promptExam: ["考前复习 · 10 道混合题", "Review · 10 mixed"],
    promptChallenge: ["深入理解 · 5 道简答", "Analysis · 5 answers"],
    creatorFootnote: ["生成后自动保存到个人题库，可随时继续作答。", "Automatically saved to your personal library, ready to practise anytime."],
    generatingTitle: ["正在生成并审题", "Generating and reviewing questions"],
    generatingHint: ["正在生成并核验题目；不合格时会自动重试，通过后才会保存。", "Questions are generated and reviewed. Failed drafts are retried; only approved sets are saved."],
  };
  const text = key => words[key]?.[zh() ? 0 : 1] || key;
  const say = (message, error = false, where = "creator-message") => {
    const node = $(where);
    node.textContent = message;
    node.classList.toggle("is-error", error);
  };
  async function api(url, options) {
    const response = await fetch(url, options);
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.msg || (zh() ? "请求失败，请重试。" : "Request failed. Please retry."));
    return data;
  }
  function bookCover(design, total) {
    const cover = document.createElement("span");
    cover.className = "bank-book-cover";
    cover.dataset.design = design;
    cover.setAttribute("aria-hidden", "true");
    const face = document.createElement("span");
    face.className = "book-face";
    const art = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS(art.namespaceURI, "use");
    const scene = ["summit","orbit","arches","tide","bloom","flight","night","geometry","sail","compass"][design];
    use.setAttribute("href", "/static/book-art.svg#"+scene);
    art.setAttribute("viewBox", "0 0 160 208");
    art.append(use);
    face.append(art);
    if (total) {
      const count = document.createElement("span");
      count.className = "book-question-count";
      count.textContent = zh() ? total+" 题" : total+(total === 1 ? " question" : " questions");
      face.append(count);
    }
    cover.append(face);
    return cover;
  }
  function filterLibrary() {
    const query = $("bank-search").value.trim().toLowerCase();
    let visible = 0;
    for (const tile of $("bank-grid").children) {
      const matches = libraryFilter === "all" || tile.dataset.status === libraryFilter;
      tile.hidden = !matches || !tile.querySelector("strong").textContent.toLowerCase().includes(query);
      if (!tile.hidden) tile.style.setProperty("--order", visible++);
    }
    for (const button of document.querySelectorAll(".library-filters button")) {
      button.setAttribute("aria-pressed", String(button.dataset.filter === libraryFilter));
    }
    $("bank-no-matches").hidden = !banks.length || visible > 0;
  }
  function resetFilters() {
    libraryFilter = "all";
    $("bank-search").value = "";
  }
  function renderLibrary() {
    const name = $("account-name").textContent.trim();
    $("bank-profile-name").textContent = name;
    $("bank-profile-avatar").textContent = (name || "U").slice(0, 1).toUpperCase();
    document.querySelector(".bank-profile-link").setAttribute("aria-label", text("profile"));
    $("bank-grid").replaceChildren();
    const full = banks.length >= 10;
    const nearFull = banks.length === 9;
    const capacity = $("bank-capacity");
    capacity.textContent = zh() ? `已保存 ${banks.length} / 10 组` : `${banks.length} / 10 sets saved`;
    capacity.classList.toggle("is-near-full", nearFull);
    capacity.classList.toggle("is-full", full);
    const warning = $("bank-capacity-warning");
    warning.hidden = !nearFull && !full;
    warning.classList.toggle("is-full", full);
    warning.textContent = full ? (zh() ? "题库已满，请删除旧题组后再创建。" : "Library full. Delete an old set before creating another.")
      : nearFull ? (zh() ? "还可创建 1 组题目。" : "You can create 1 more question set.") : "";
    $("creator-capacity-hint").classList.toggle("is-near-full", nearFull || full);
    $("creator-capacity-hint").textContent = full ? warning.textContent : nearFull
      ? (zh() ? "已保存 9 / 10 组，这是最后一个可用位置。" : "9 / 10 sets saved. This is your last available slot.")
      : (zh() ? `已保存 ${banks.length} / 10 组 · 生成后自动入库` : `${banks.length} / 10 sets saved · New sets save automatically`);
    $("sidebar-bank-count").textContent = banks.length;
    $("bank-empty-note").hidden = banks.length > 0;
    document.querySelector(".library-controls").hidden = !banks.length;
    if (!banks.length) resetFilters();
    // Assign from oldest to newest so adding a set keeps the existing covers.
    const designs = new Map();
    const palette = [0,1,2,3,4,5,6,7,8,9];
    for (const bank of [...banks].reverse()) {
      const hash = Array.from(bank.id).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 0);
      const [design] = palette.splice(hash % palette.length, 1);
      designs.set(bank.id, design);
    }
    banks.forEach(bank => {
      const tile = document.createElement("div");
      tile.className = "bank-tile saved-bank-tile";
      const open = document.createElement("button");
      open.type = "button";
      open.className = "bank-open-btn";
      const total = bank.questions.length;
      const cover = bookCover(designs.get(bank.id), total);
      const title = document.createElement("strong"); title.textContent = bank.title;
      const caption = document.createElement("small");
      const answered = Math.min(total, (bank.progress.answeredFlags || []).filter(Boolean).length);
      tile.dataset.status = total && answered === total ? "done" : answered ? "active" : "new";
      caption.textContent = `${answered} / ${total} ${zh() ? "已完成" : "completed"}`;
      const progress = document.createElement("span");
      progress.className = "book-progress";
      progress.setAttribute("aria-hidden","true");
      progress.style.setProperty("--completed", (answered / (total || 1) * 100) + "%");
      open.append(cover, title, progress, caption);
      open.title = `${bank.title} · ${new Date(bank.created_at).toLocaleDateString()}`;
      open.addEventListener("click", () => openBank(bank));
      const remove = document.createElement("button");
      remove.type = "button"; remove.className = "bank-delete-btn";
      remove.title = zh() ? "删除题组" : "Delete set";
      remove.setAttribute("aria-label", (zh() ? "删除题组：" : "Delete set: ") + bank.title);
      remove.addEventListener("click", async () => {
        if (!confirm(zh() ? `删除「${bank.title}」？该题组和作答记录将被移除。` : `Delete “${bank.title}” and its saved answers?`)) return;
        try {
          await api(`/api/question_sets/${bank.id}`, { method: "DELETE" });
          banks = banks.filter(item => item.id !== bank.id);
          if (activeBank?.id === bank.id) activeBank = null;
          renderLibrary();
          say(zh() ? "题组已删除。" : "Question set deleted.", false, "bank-page-message");
        } catch (err) { say(err.message, true, "bank-page-message"); }
      });
      tile.append(open, remove); $("bank-grid").appendChild(tile);
    });
    filterLibrary();
    $("create-bank-btn").classList.toggle("at-capacity", full);
    $("create-bank-btn").title = full ? warning.textContent : "";
    updateGenerateAvailability();
  }
  async function loadLibrary() {
    const epoch = resetEpoch;
    try {
      const data = await api("/api/question_sets");
      if (epoch !== resetEpoch) return;
      banks = data.banks; renderLibrary();
    } catch (err) { if (epoch === resetEpoch) say(err.message, true, "bank-page-message"); }
  }
  function showLibrary() {
    window.reviewUI?.leave();
    window.templateUI?.leave();
    openEpoch += 1;
    window.groupUI?.leave();
    window.examUI?.leave();
    scheduleSave(true);
    $("bank-library-view").hidden = false;
    $("bank-practice-view").hidden = true;
    $("nav-library").classList.add("active"); $("nav-library").setAttribute("aria-current", "page");
    $("nav-practice").classList.remove("active"); $("nav-practice").removeAttribute("aria-current");
    renderLibrary();
    revealWorkspace("bank-library-view");
  }
  function restoreMaterialSelection() {
    if (!activeBank || $("create-bank-dialog").open) return;
    const selected = activeBank.settings.selected_docs || [];
    document.querySelectorAll(".material-checkbox").forEach(cb => { cb.checked = selected.includes(cb.value); });
  }
  async function openBank(bank) {
    window.templateUI?.leave();
    const epoch = ++openEpoch;
    window.groupUI?.leave();
    window.examUI?.leave();
    scheduleSave(true);
    try { await saveChain; } catch (_) {
      if (epoch !== openEpoch) return;
      say(zh() ? "上一题组的作答尚未保存，暂时无法切换，请重试。" : "Your previous answers have not saved. Retry before switching sets.", true, "bank-page-message");
      return;
    }
    let practice = null;
    if (epoch !== openEpoch) return;
    say(zh() ? '正在恢复作答…' : 'Restoring answers…', false, 'bank-page-message');
    try {
      const response = await api(`/api/practice/banks/${encodeURIComponent(bank.id)}`);
      practice = response.practice || null;
      if (bank.structured_questions?.length && !practice?.round_id) throw new Error('Practice service version mismatch');
    } catch (err) {
      if (epoch !== openEpoch) return;
      say((zh() ? '恢复练习失败，请重试：' : 'Could not restore practice: ') + err.message, true, 'bank-page-message');
      return;
    }
    if (epoch !== openEpoch) return;
    say('', false, 'bank-page-message');
    window.reviewUI?.leave();
    activeBank = null;
    practiceRoundId = practice?.round_id || null;
    activeQuestionType = bank.settings.question_type?.includes(",") ? "mixed" : (bank.settings.question_type || "fill_blank");
    setQuestions(bank.reply, bank.questions);
    // Use the server's canonical split, shared by all browsers.
    questionList = bank.questions.slice();
    const saved = bank.progress;
    const array = (key, defaultValue) => questionList.map((_, i) => saved[key]?.[i] ?? defaultValue);
    questionAnswers = array("questionAnswers", ""); questionEvaluations = array("questionEvaluations", "");
    questionGrades = array("questionGrades", null);
    answeredFlags = array("answeredFlags", false); questionExplainText = array("questionExplainText", "");
    questionExplainStage = array("questionExplainStage", 0);
    scenarioQuestionTexts = array("scenarioQuestionTexts", ""); scenarioAnswers = array("scenarioAnswers", "");
    scenarioEvaluations = array("scenarioEvaluations", "");
    scenarioExplainStage = array("scenarioExplainStage", 0); scenarioExplainText = array("scenarioExplainText", "");
    qaHistory = []; scenarioQaHistory = []; currentScenarioIndex = null; chatHistory = [];
    currentQuestionIndex = Math.min(Math.max(Number(saved.currentQuestionIndex) || 0, 0), questionList.length - 1);
    currentRoundId = saved.currentRoundId || null; hasShownRoundFeedback = Boolean(saved.hasShownRoundFeedback);
    showCompletionOverview = false;
    const hadLegacyAnswers = answeredFlags.some(Boolean);
    if (practiceRoundId) answeredFlags.fill(false);
    if (bank.structured_questions?.length) {
      questionGrades.fill(null); questionEvaluations.fill('');
    }
    for (const entry of practice?.answers || []) {
      const i = entry.index;
      if (!Number.isInteger(i) || i < 0 || i >= questionList.length) continue;
      const newerDraft = Number(saved._server_saved_at || 0) > Number(entry.updated_at || Infinity) &&
        String(questionAnswers[i]).trim() !== String(entry.answer).trim();
      if (!newerDraft) questionAnswers[i] = entry.answer;
      questionGrades[i] = newerDraft ? null : entry.grade;
      questionEvaluations[i] = newerDraft ? '' : (entry.feedback || '');
      answeredFlags[i] = !newerDraft && entry.status === 'graded' && Boolean(entry.grade);
    }
    wrongQuestions = buildFullRoundItems().filter(item => ['wrong','partial'].includes(item.verdict)).map(item => ({ ...item, feedback: item.evaluation }));
    activeBank = bank;
    restoreMaterialSelection();
    $("active-bank-title").textContent = bank.title;
    window.mathUI.setText($("exam-feedback"), roundFeedbackText(saved.examFeedback));
    $("bank-library-view").hidden = true; $("bank-practice-view").hidden = false;
    $("nav-library").classList.remove("active"); $("nav-library").removeAttribute("aria-current");
    $("nav-practice").classList.add("active"); $("nav-practice").setAttribute("aria-current", "page");
    renderQuestionCard(); renderScoreChart();
    revealWorkspace("bank-practice-view");
    $("bank-save-status").textContent = zh() ? "作答自动保存" : "Answers save automatically";
    if (practiceRoundId && hadLegacyAnswers && !(practice?.answers || []).length) {
      $("bank-save-status").textContent = zh() ? '历史作答已保留；重新提交后计入服务端评分。' : 'Historical answers retained; resubmit to obtain server-verified marks.';
    }
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  function snapshot() {
    return JSON.parse(JSON.stringify({ questionAnswers, questionEvaluations, questionGrades, answeredFlags, currentQuestionIndex,
      questionExplainText, questionExplainStage, scenarioQuestionTexts, scenarioAnswers, scenarioEvaluations,
      scenarioExplainStage, scenarioExplainText, currentRoundId, hasShownRoundFeedback,
      examFeedback: window.mathUI.source($("exam-feedback")) }));
  }
  function scheduleSave(immediate = false) {
    clearTimeout(timer);
    if (!activeBank) return;
    const bank = activeBank;
    const progress = snapshot();
    bank.progress = progress;
    const epoch = resetEpoch;
    const save = () => {
      saveChain = saveChain.catch(() => {}).then(async () => {
        if (epoch !== resetEpoch) return;
        $("bank-save-status").textContent = zh() ? "正在保存…" : "Saving…";
        try {
          const data = await api(`/api/question_sets/${bank.id}/progress`, {
            method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ progress, version: bank.version }),
          });
          bank.version = data.version;
          if (epoch === resetEpoch) $("bank-save-status").textContent = zh() ? "已保存" : "Saved";
        } catch (err) {
          if (epoch === resetEpoch) $("bank-save-status").textContent = (zh() ? "保存失败：" : "Save failed: ") + err.message;
          throw err;
        }
      });
      // Preserve the rejected chain for the next save while preventing unhandled rejections.
      saveChain.catch(() => {});
    };
    if (immediate) save(); else timer = setTimeout(save, 650);
  }
  function renderProgress() {
    if (!activeBank) return;
    document.querySelectorAll(".practice-numbers button").forEach((button, i) => {
      button.classList.toggle("done", !!answeredFlags[i]);
    });
    const done = answeredFlags.filter(Boolean).length;
    $("active-bank-meta").textContent = zh()
      ? `共 ${questionList.length} 题 · 已完成 ${done} 题`
      : `${questionList.length} questions · ${done} completed`;
    scheduleSave();
  }
  function updateGenerateAvailability() {
    const prompt = $("user-input").value.trim();
    const selected = document.querySelectorAll(".material-checkbox:checked").length;
    const inputFiles = $("file-input").files?.length || 0;
    $("creator-source-summary").textContent = selected
      ? (zh() ? `${selected} 份资料` : `${selected} materials`)
      : (inputFiles ? (zh() ? "资料上传中…" : "Uploading…") : "");
    $("send-btn").disabled = ui.busy || sourceBusy || banks.length >= 10 || (!prompt && !selected) || (selected > 0 && !kbReady);
    $("import-materials-btn").disabled = ui.busy || sourceBusy;
    $("import-url-btn").disabled = ui.busy || sourceBusy;
    $("close-creator-btn").disabled = ui.busy || sourceBusy;
    if (!ui.busy) $("send-btn").textContent = zh() ? "生成题库" : "Generate set";
  }
  function translate() {
    document.querySelectorAll("[data-bank-i18n]").forEach(el => { el.textContent = text(el.dataset.bankI18n); });
    $("bank-search").placeholder = text("search");
    $("bank-search").setAttribute("aria-label", text("search"));
    document.querySelector(".library-filters").setAttribute("aria-label", text("filterSets"));
    $("user-input").placeholder = zh()
      ? "在这里输入出题要求，或粘贴学习内容。例如：根据第三讲生成 10 道中等难度选择题，重点考查基本概念和实际应用。"
      : "Describe your requirements or paste study text. For example: create 10 medium-difficulty multiple-choice questions from Lecture 3, focusing on core concepts and applications.";
    $("bank-title-input").placeholder = zh() ? "例如：第三讲 · 考前练习" : "e.g. Lecture 3 · Exam practice";
    $("close-creator-btn").setAttribute("aria-label", zh() ? "关闭创建窗口" : "Close creator");
    const paperHint = document.querySelector(".exam-db-box .hint");
    if (paperHint) paperHint.textContent = zh() ? "上传模拟卷，学习其题型顺序和措辞风格。模板中的知识不作为出题来源。" : "Upload a model paper to follow its question sequence and wording. Template knowledge is not used as question content.";
    renderLibrary(); updateGenerateAvailability(); renderProgress();
  }
  function openCreator() {
    if (banks.length >= 10) return say(zh() ? "题库已满（10 组），请先删除一组后再创建。" : "Your library is full (10 sets). Delete a set before creating another.", true, "bank-page-message");
    const dialog = $("create-bank-dialog");
    if (dialog.open) return;
    say(""); dialog.showModal();
    updateGenerateAvailability(); $("user-input").focus();
  }
  const ui = window.bankUI = {
    leave() { openEpoch += 1; scheduleSave(true); },
    get activeID() { return activeBank?.id; },
    get practiceRoundId() { return practiceRoundId; },
    busy: false, message: say, translate, renderProgress, scheduleSave, restoreMaterialSelection, updateGenerateAvailability,
    setBusy(value) {
      this.busy = value;
      $("close-creator-btn").disabled = value;
      $("create-bank-dialog").classList.toggle("is-generating", value);
      $("create-bank-dialog").setAttribute("aria-busy", String(value));
      $("creator-dialog-scroll").inert = value;
      $("creator-generation-overlay").hidden = !value;
      if (value) $("creator-generation-overlay").focus({ preventScroll:true });
      else if ($("create-bank-dialog").open) $("user-input").focus({ preventScroll:true });
    },
    async created(bank) {
      resetFilters();
      banks.unshift(bank);
      $("create-bank-dialog").close();
      showLibrary();
      say(zh() ? `「${bank.title}」已保存，点击题组开始练习。` : `“${bank.title}” saved. Open the set to start practising.`, false, "bank-page-message");
      const tile = $("bank-grid").querySelector(".saved-bank-tile");
      tile?.classList.add("just-created"); tile?.querySelector("button")?.focus();
    },
    reset() {
      openEpoch += 1;
      window.groupUI?.reset();
      window.templateUI?.reset();
      window.examUI?.reset();
      resetEpoch += 1; clearTimeout(timer); activeBank = null; practiceRoundId = null; banks = [];
      sourceAbort?.abort(); sourceAbort=null; sourceBusy=false;
      $("creator-url-input").disabled=false; $("creator-url-submit").disabled=false;
      $("creator-url-input").value=""; $("creator-url-panel").hidden=true;
      $("import-url-btn").setAttribute('aria-expanded','false');
      this.setBusy(false);
      $("create-bank-dialog").close(); showLibrary();
      say("", false, "bank-page-message");
      $("user-input").value = ""; $("bank-title-input").value = "";
      loadLibrary();
    },
  };
  document.addEventListener("DOMContentLoaded", () => {
    const fan = document.querySelector(".library-fan");
    fan.append(bookCover(3), bookCover(2), bookCover(1));
    fan.addEventListener("click", openCreator);
    $("bank-search").addEventListener("input", filterLibrary);
    for (const button of document.querySelectorAll(".library-filters button")) {
      button.addEventListener("click", () => { libraryFilter = button.dataset.filter; filterLibrary(); });
    }
    $("bank-no-matches").querySelector("button").addEventListener("click", () => {
      resetFilters();
      filterLibrary();
      $("bank-search").focus();
    });
    $("create-bank-btn").addEventListener("click", openCreator);
    $("nav-library").addEventListener("click", showLibrary);
    $("back-to-bank-btn").addEventListener("click", showLibrary);
    $("nav-practice").addEventListener("click", () => {
      if (activeBank) openBank(activeBank);
      else if (banks.length) openBank(banks[0]);
      else { showLibrary(); say(zh() ? "先创建一组题目，再开始练习。" : "Create a question set to start practising.", false, "bank-page-message"); }
    });
    $("close-creator-btn").addEventListener("click", () => { if (!ui.busy) $("create-bank-dialog").close(); });
    $("create-bank-dialog").addEventListener("cancel", event => { if (ui.busy || sourceBusy) event.preventDefault(); });
    $("create-bank-dialog").addEventListener("close", restoreMaterialSelection);
    $("import-url-btn").addEventListener("click", () => {
      const panel = $("creator-url-panel"); panel.hidden = !panel.hidden;
      $("import-url-btn").setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) $("creator-url-input").focus({preventScroll:true});
    });
    $("creator-url-panel").addEventListener("submit", async event => {
      event.preventDefault(); if (sourceBusy || ui.busy) return;
      const epoch=resetEpoch, selected=new Set(Array.from(document.querySelectorAll('.material-checkbox:checked'), cb=>cb.value));
      sourceBusy=true; sourceAbort=new AbortController(); $("creator-url-submit").disabled=true; $("creator-url-input").disabled=true;
      updateGenerateAvailability(); say(zh() ? "正在读取链接并加入知识库，请稍候…" : "Reading the URL and updating your knowledge base…");
      let saved=[];
      try {
        const response=await fetch('/api/material/import_url',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:$("creator-url-input").value.trim()}),signal:sourceAbort.signal});
        const data=await response.json(); saved=data.saved||[];
        if(epoch!==resetEpoch)return;
        if(!response.ok||!data.ok)throw new Error(data.msg||(zh()?"链接导入失败，请重试。":"URL import failed. Please retry."));
        await refreshKbStats(); if(epoch!==resetEpoch)return;
        document.querySelectorAll('.material-checkbox').forEach(cb=>{cb.checked=selected.has(cb.value)||saved.includes(cb.value);});
        $("creator-url-input").value=""; $("creator-url-panel").hidden=true; $("import-url-btn").setAttribute('aria-expanded','false');
        say(zh()?"链接内容已加入参考资料并自动选中，可以开始出题。":"Imported and selected. You can now generate questions.");
      } catch(error) {if(epoch===resetEpoch){if(saved.length)await refreshKbStats();say(error.message,true);}}
      finally {if(epoch===resetEpoch){sourceBusy=false;sourceAbort=null;$("creator-url-submit").disabled=false;$("creator-url-input").disabled=false;updateGenerateAvailability();}}
    });
    $("import-materials-btn").addEventListener("click", () => $("file-input").click());
    $("file-input").addEventListener("change", async () => {
      if (!$("file-input").files.length) return;
      kbReady = false; updateGenerateAvailability();
      await uploadFiles(); updateGenerateAvailability();
    });
    $("user-input").addEventListener("input", updateGenerateAvailability);
    $("create-bank-dialog").addEventListener("change", updateGenerateAvailability);
    $("bank-practice-view").addEventListener("input", () => scheduleSave());
    $("bank-practice-view").addEventListener("click", () => queueMicrotask(() => scheduleSave()));
    document.addEventListener("visibilitychange", () => { if (document.hidden) scheduleSave(true); });
    document.querySelectorAll("[data-prompt-example]").forEach(button => {
      button.addEventListener("click", () => {
        const prompts = {
          basics: ["根据所选资料生成 5 道基础概念填空题，难度偏低。", "Create 5 easy fill-in-the-blank questions about core concepts in the selected materials."],
          choice: ["根据所选资料生成 10 道中等难度的单项选择题，每题提供 A、B、C、D 四个选项，考查核心知识点。", "Create 10 medium-difficulty multiple-choice questions from the selected materials, each with four options A, B, C and D, covering core concepts."],
          exam: ["根据所选资料生成 10 道中等难度的考前复习题，包含选择、填空和简答。", "Create 10 medium exam-review questions from the selected materials, mixing multiple choice, fill-in-the-blank and short answer."],
          challenge: ["根据所选资料生成 5 道高难度简答题，考查比较、分析与实际应用。", "Create 5 challenging short-answer questions about comparison, analysis and application using the selected materials."],
        };
        $("user-input").value = prompts[button.dataset.promptExample][zh() ? 0 : 1];
        updateGenerateAvailability(); $("user-input").focus();
      });
    });
    translate(); loadLibrary();
    revealWorkspace("bank-library-view");
  });
})();
