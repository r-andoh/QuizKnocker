/**
 * QuizKnocker - Admin Dashboard Logic
 * 2-Column Split Light Dashboard.
 * 4-Choice buttons rendered across 2 rows (1st row: AB, 2nd row: CD).
 * Correct answer dropdown, free answer checkbox, drag & drop reordering, response reset.
 */

document.addEventListener('DOMContentLoaded', () => {
  const store = window.store;
  if (!store) {
    console.error('Store not initialized');
    return;
  }

  // Active Selected Question ID for Inspector Panel
  let selectedQuestionId = store.state.currentQuestionId || store.state.questions[0]?.id || null;
  let draggedMemberId = null;
  let draggedTeamId = null;
  let draggedQuestionId = null;

  // DOM Elements
  const headerTeamScores = document.getElementById('headerTeamScores');
  const matrixThead = document.getElementById('matrixThead');
  const matrixTbody = document.getElementById('matrixTbody');
  const btnCommitOBS = document.getElementById('btnCommitOBS');
  const pendingBadge = document.getElementById('pendingBadge');

  // Inspector Tabs
  const inspectorTabBtns = document.querySelectorAll('.inspector-tab-btn');
  const inspectorTabContents = document.querySelectorAll('.inspector-tab-content');

  // Question Inspector Elements (Tab 1: 問題の一覧・編集)
  const btnNewQuestion = document.getElementById('btnNewQuestion');

  // Team & Member Form Elements (Tab 2: 参加者の設定)
  const teamFormSummary = document.getElementById('teamFormSummary');
  const teamForm = document.getElementById('teamForm');
  const editTeamIdInput = document.getElementById('editTeamIdInput');
  const teamNameInput = document.getElementById('teamNameInput');
  const teamColorInput = document.getElementById('teamColorInput');
  const btnSaveTeam = document.getElementById('btnSaveTeam');
  const btnCancelEditTeam = document.getElementById('btnCancelEditTeam');
  const teamsListContainer = document.getElementById('teamsListContainer');

  const memberFormSummary = document.getElementById('memberFormSummary');
  const memberForm = document.getElementById('memberForm');
  const editMemberIdInput = document.getElementById('editMemberIdInput');
  const memberTeamSelect = document.getElementById('memberTeamSelect');
  const memberNameInput = document.getElementById('memberNameInput');
  const memberAvatarInput = document.getElementById('memberAvatarInput');
  const btnSaveMember = document.getElementById('btnSaveMember');
  const btnCancelEditMember = document.getElementById('btnCancelEditMember');
  const memberIsLeaderInput = document.getElementById('memberIsLeaderInput');
  const membersListContainer = document.getElementById('membersListContainer');

  // CSV & System Settings (Tab 3: その他)
  const btnExportQuestionsCSV = document.getElementById('btnExportQuestionsCSV');
  const importQuestionsFile = document.getElementById('importQuestionsFile');
  const btnExportFullJSON = document.getElementById('btnExportFullJSON');
  const importBackupFile = document.getElementById('importBackupFile');
  const setBgTransparent = document.getElementById('setBgTransparent');
  const resetResponsesBtn = document.getElementById('resetResponsesBtn');
  const resetDefaultBtn = document.getElementById('resetDefaultBtn');


  // --- Tab Navigation in Right Column with Sliding Tab Indicator ---
  function updateTabIndicator() {
    const activeBtn = document.querySelector('.inspector-tab-btn.active');
    const indicator = document.getElementById('inspectorTabIndicator');
    if (activeBtn && indicator) {
      indicator.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
      indicator.style.width = `${activeBtn.offsetWidth}px`;
    }
  }

  inspectorTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.classList.contains('active')) return;

      inspectorTabBtns.forEach(b => b.classList.remove('active'));
      inspectorTabContents.forEach(c => c.classList.remove('active'));

      btn.classList.add('active');
      const targetId = btn.getAttribute('data-tab');
      const targetContent = document.getElementById(targetId);
      if (targetContent) {
        targetContent.classList.add('active');
      }

      updateTabIndicator();
    });
  });

  setTimeout(updateTabIndicator, 50);
  window.addEventListener('resize', updateTabIndicator);


  // --- Dynamic Favicon Updater (🧠 visible / 💤 hidden) ---
  function updateFaviconAndTitle() {
    const isOverlayVisible = store.state.settings?.overlayVisible !== false;
    const faviconEmoji = isOverlayVisible ? '🧠' : '💤';
    const statusText = isOverlayVisible ? '' : ' [非表示]';

    // 1. Update document title (Clean without emoji)
    document.title = `QuizKnocker - 管理ダッシュボード${statusText}`;

    // 2. Update favicon icon link
    let link = document.querySelector("link[rel*='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = `data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>${faviconEmoji}</text></svg>`;
  }

  // --- Master Render Function ---
  function renderAll() {
    renderHeaderScores();
    renderMatrixTable();
    renderQuestionList();
    renderTeamsSection();
    renderMembersSection();
    renderQuestionTypesSection();
    renderSettingsSection();
    renderBackupFileList();
    renderCommitOBSButton();
    updateFaviconAndTitle();
  }

  let wasPendingState = false;

  function renderCommitOBSButton() {
    const buttons = document.querySelectorAll('#btnCommitOBS, .obs-update-btn');
    const badges = document.querySelectorAll('#pendingBadge, .pending-badge');
    const undoButtons = document.querySelectorAll('#btnUndoOBS, .matrix-undo-btn');
    const hasPending = !!store.hasPendingChanges;
    const canUndo = store && typeof store.canUndo === 'function' && store.canUndo();

    buttons.forEach(btn => {
      if (hasPending) {
        btn.classList.add('has-pending');
        btn.removeAttribute('disabled');
        btn.style.pointerEvents = 'auto';
        if (!wasPendingState) {
          btn.classList.remove('shake-once');
          void btn.offsetWidth;
          btn.classList.add('shake-once');
        }
      } else {
        btn.classList.remove('has-pending', 'shake-once');
        btn.setAttribute('disabled', 'true');
        btn.style.pointerEvents = 'none';
      }
    });

    badges.forEach(badge => {
      badge.style.display = hasPending ? 'inline-block' : 'none';
    });

    undoButtons.forEach(btn => {
      if (canUndo) {
        btn.classList.remove('disabled');
        btn.removeAttribute('disabled');
        btn.title = '直前のOBS更新を取り消して元に戻す (Ctrl+Z)';
      } else {
        btn.classList.add('disabled');
        btn.setAttribute('disabled', 'true');
        btn.title = '戻せる履歴がありません';
      }
    });

    wasPendingState = hasPending;
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('#btnCommitOBS, .obs-update-btn');
    if (btn) {
      if (!store.hasPendingChanges) return;
      store.commitAndBroadcast();
      renderAll();
    }
  });

  window.handleUndo = function(btn) {
    if (!store || typeof store.canUndo !== 'function' || !store.canUndo()) {
      return;
    }
    if (!confirm('本当に戻しますか？')) {
      return;
    }
    const success = store.undo();
    if (success) {
      renderAll();
      if (btn) {
        btn.classList.remove('shake-once');
        void btn.offsetWidth;
        btn.classList.add('shake-once');
      }
    }
  };

  // Keyboard shortcut: Ctrl+Z / Cmd+Z to Undo
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
      const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') {
        return; // Native undo inside form inputs
      }
      if (store && typeof store.canUndo === 'function' && store.canUndo()) {
        e.preventDefault();
        window.handleUndo();
      }
    }
  });

  window.toggleOverlayVisibility = function() {
    store.toggleOverlayVisibility();
    renderAll();
  };

  window.addEventListener('QUIZE_KNOCKER_PENDING_CHANGE', () => {
    renderCommitOBSButton();
  });

  // --- HEADER TEAM SCORES (Safely guarded if element exists) ---
  function renderHeaderScores() {
    if (!headerTeamScores) return;
    headerTeamScores.innerHTML = '';
    const computed = store.getComputedScores();

    store.state.teams.forEach(team => {
      const score = computed.teamScores[team.id] || 0;
      const badge = document.createElement('div');
      badge.style.cssText = `
        display: flex;
        align-items: center;
        gap: 6px;
        background: #ffffff;
        border: 1px solid ${team.color || '#cbd5e1'};
        padding: 4px 12px;
        border-radius: 20px;
        font-weight: 800;
        box-shadow: var(--shadow-sm);
      `;
      badge.innerHTML = `
        <span class="color-dot" style="background:${team.color || '#3b82f6'};"></span>
        <span style="font-size:0.85rem;">${escapeHTML(team.name)}:</span>
        <span style="color:${team.color || '#2563eb'}; font-size:1.1rem;">${score} <small style="font-size:0.75rem;">PT</small></span>
      `;
      headerTeamScores.appendChild(badge);
    });
  }


  // --- MATRIX TABLE ---
  function renderMatrixTable() {
    const computed = store.getComputedScores();
    const questions = store.state.questions;

    // Group members by team for column alignment
    const sortedMembers = [];
    store.state.teams.forEach(team => {
      const teamMembers = store.state.members.filter(m => m.teamId === team.id);
      sortedMembers.push(...teamMembers);
    });
    const unassignedMembers = store.state.members.filter(m => !m.teamId || !store.state.teams.some(t => t.id === m.teamId));
    sortedMembers.push(...unassignedMembers);

    // 1. RENDER 2-ROW THEAD
    const isOverlayVisible = store.state.settings?.overlayVisible !== false;
    const canUndo = store && typeof store.canUndo === 'function' && store.canUndo();
    let row1HTML = '<tr>';
    row1HTML += `
      <th rowspan="2" class="question-col-header" style="vertical-align: middle; text-align: center; padding: 6px 8px;">
        <div class="matrix-header-controls">
          <div class="matrix-header-top-row">
            <button type="button" id="btnToggleOverlay" class="btn-overlay-toggle ${isOverlayVisible ? 'visible' : 'hidden'}" onclick="window.toggleOverlayVisibility()" title="OBS画面でのスコアボード表示/非表示を切り替え">
              <i class="fa-solid ${isOverlayVisible ? 'fa-eye' : 'fa-eye-slash'}"></i>
              <span>${isOverlayVisible ? '表示中' : '非表示中'}</span>
            </button>
            <button type="button" class="obs-icon-btn matrix-copy-url-btn" id="btnCopyOBSUrl" onclick="window.copyOBSUrl(this)" title="OBS表示ページのURLをコピー">
              <i class="fa-regular fa-copy"></i>
            </button>
          </div>
          <div class="matrix-header-bottom-row">
            <button type="button" id="btnCommitOBS" class="obs-update-btn matrix-obs-btn ${store.hasPendingChanges ? 'has-pending' : ''}" title="OBS画面に変更内容を反映">
              <i class="fa-solid fa-rotate"></i> OBS画面を更新
              <span id="pendingBadge" class="pending-badge" style="display:${store.hasPendingChanges ? 'inline-block' : 'none'};">未反映あり</span>
            </button>
            <button type="button" id="btnUndoOBS" class="matrix-undo-btn ${canUndo ? '' : 'disabled'}" onclick="window.handleUndo(this)" title="${canUndo ? '直前のOBS更新を取り消して元に戻す (Ctrl+Z)' : '戻せる履歴がありません'}">
              <i class="fa-solid fa-arrow-rotate-left"></i>
            </button>
          </div>
        </div>
      </th>
    `;

    store.state.teams.forEach(team => {
      const teamMembers = sortedMembers.filter(m => m.teamId === team.id);
      if (teamMembers.length > 0) {
        const teamTotalScore = computed.teamScores[team.id] || 0;
        row1HTML += `
          <th colspan="${teamMembers.length}" class="team-group-header">
            <div class="team-header-total-score" style="--team-color: ${team.color || '#2563eb'};">${teamTotalScore} <small style="font-size:0.95rem; font-weight:800; opacity:0.85; margin-left:1px;">PT</small></div>
            <div class="team-header-name">
              <span class="color-dot" style="background:${team.color || '#3b82f6'}; display:inline-block; margin-right:4px;"></span>
              ${escapeHTML(team.name)}
            </div>
          </th>
        `;
      }
    });

    if (unassignedMembers.length > 0) {
      row1HTML += `
        <th colspan="${unassignedMembers.length}" class="team-group-header">
          <div class="team-header-name" style="color:var(--text-sub);">未所属 (-)</div>
        </th>
      `;
    }
    row1HTML += '</tr>';

    let row2HTML = '<tr>';
    sortedMembers.forEach(mem => {
      const memScore = computed.memberScores[mem.id] || 0;
      const crownHTML = mem.isLeader ? `<div style="line-height:1; margin-bottom:1px;"><i class="fa-solid fa-crown" title="チームリーダー" style="color:#f59e0b; font-size:0.78rem;"></i></div>` : '';
      row2HTML += `
        <th class="member-col-header">
          <div class="member-header-name">
            ${crownHTML}
            <span class="member-name-text">${escapeHTML(mem.name)}</span>
          </div>
          <div class="member-header-score">${memScore} pt</div>
        </th>
      `;
    });
    row2HTML += '</tr>';

    matrixThead.innerHTML = row1HTML + row2HTML;

    // Dynamically calculate sticky top offset for the 2nd row header (Member row)
    requestAnimationFrame(() => {
      const row1 = matrixThead.querySelector('tr:first-child');
      if (row1) {
        const r1Height = row1.offsetHeight;
        matrixThead.querySelectorAll('tr:nth-child(2) th').forEach(th => {
          th.style.top = `${r1Height}px`;
        });
      }
    });

    // 2. RENDER TBODY (Rows = Questions)
    matrixTbody.innerHTML = '';

    questions.forEach((q) => {
      const isSelected = q.id === selectedQuestionId;
      const isCurrentOBS = q.id === store.state.currentQuestionId;
      const qResponses = store.state.responses[q.id] || {};

      // Check if at least 1 member has answered this question
      const hasResponses = Object.keys(qResponses).some(mId => {
        const r = qResponses[mId];
        return r && r.answer !== undefined && r.answer !== '';
      });

      const tr = document.createElement('tr');
      tr.className = `question-row ${isSelected ? 'selected-row' : ''}`;
      tr.setAttribute('data-qid', q.id);
      tr.onclick = (e) => {
        if (q.id !== selectedQuestionId) {
          window.selectQuestionRow(q.id);
        }
      };

      const formatTagStr = getQuestionFormatTag(q);
      const isTeam = (q.targetScope === 'team');
      const scopeIconHTML = isTeam
        ? `<i class="fa-solid fa-users" title="チーム問題" style="font-size:0.8rem; color:var(--text-sub);"></i>`
        : `<i class="fa-solid fa-user" title="個人問題" style="font-size:0.76rem; color:var(--text-sub);"></i>`;
      let rowHTML = `
        <td class="question-cell ${hasResponses ? 'has-responses' : ''}" onclick="window.selectQuestionRow('${q.id}')">
          <div class="q-row1" style="display:flex; align-items:center; justify-content:space-between; width:100%;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              ${scopeIconHTML}
              <span style="font-weight:700;">${escapeHTML(q.title || '')}</span>
              <span style="color:var(--text-sub); font-size:0.75rem;">${formatTagStr}</span>
              <span style="color:var(--accent-green); font-size:0.75rem; margin-left:4px;">正解：${escapeHTML(q.correctAnswer || '')}</span>
            </div>
            <span class="q-points-badge" style="margin-left:auto;">${q.points || 0} pt</span>
          </div>
          <div class="q-row2">${escapeHTML(q.text || '')}</div>
        </td>
      `;

      // Respondent Column Cells
      if (q.targetScope === 'team') {
        // Team Question: Merge response cells for each team
        store.state.teams.forEach(t => {
          const tMembers = sortedMembers.filter(m => m.teamId === t.id);
          if (tMembers.length === 0) return;

          const colSpan = tMembers.length;
          const repMem = tMembers[0];
          const resp = (repMem && qResponses[repMem.id]) || { answer: '', isCorrect: null, points: q.points };

          let isCorrect = resp.isCorrect;
          if (isCorrect === undefined || isCorrect === null) {
            if (resp.answer !== undefined && resp.answer !== '') {
              if (q.type === 'sort4') {
                const cleanUserAns = String(resp.answer).replace(/[^a-dA-D]/g, '').toLowerCase();
                const cleanCorrectAns = String(q.correctAnswer).replace(/[^a-dA-D]/g, '').toLowerCase();
                isCorrect = (cleanUserAns.length === 4 && cleanUserAns === cleanCorrectAns);
              } else {
                const cleanUserAns = String(resp.answer).trim().toLowerCase();
                const cleanCorrectAns = String(q.correctAnswer).trim().toLowerCase();
                isCorrect = (cleanUserAns === cleanCorrectAns);
              }
            } else {
              isCorrect = null;
            }
          }

          const choices = store.getQuestionChoices ? store.getQuestionChoices(q) : [];
          const isFreeAnswer = (!choices || choices.length === 0);

          let cellClass = 'response-cell cell-team-merged';
          if (isCorrect === true) {
            cellClass += ' cell-correct';
          } else if (isCorrect === false && !isFreeAnswer) {
            cellClass += ' cell-wrong';
          }

          let answerWidgetHTML = '';

          if (q.type === 'sort4') {
            answerWidgetHTML = renderSortWidgetHTML(q, resp, isSelected, t.id, true);
          } else if (choices && choices.length > 0) {
            const isMarubatsu = (choices.length === 2 && choices.includes('○') && choices.includes('✕'));
            const isChoice4 = (choices.length === 4);

            if (isMarubatsu) {
              answerWidgetHTML = `
                <div class="quick-choice-btns">
                  <button class="btn-choice btn-team-choice maru ${resp.answer === '○' ? 'active' : ''}" data-qid="${q.id}" data-teamid="${t.id}" data-ans="○" title="${!isSelected ? '問題を選択すると回答できます' : '○'}" ${!isSelected ? 'disabled' : ''}>
                    <i class="fa-regular fa-circle"></i>
                  </button>
                  <button class="btn-choice btn-team-choice batsu ${resp.answer === '✕' ? 'active' : ''}" data-qid="${q.id}" data-teamid="${t.id}" data-ans="✕" title="${!isSelected ? '問題を選択すると回答できます' : '✕'}" ${!isSelected ? 'disabled' : ''}>
                    <i class="fa-solid fa-xmark"></i>
                  </button>
                </div>
              `;
            } else if (isChoice4) {
              answerWidgetHTML = `
                <div class="quick-choice-btns choice4-grid">
                  <div class="choice4-row">
                    <button class="btn-choice btn-team-choice ${resp.answer === choices[0] ? 'active' : ''}" data-qid="${q.id}" data-teamid="${t.id}" data-ans="${escapeHTML(choices[0])}" title="${!isSelected ? '問題を選択すると回答できます' : ''}" ${!isSelected ? 'disabled' : ''}>${escapeHTML(choices[0])}</button>
                    <button class="btn-choice btn-team-choice ${resp.answer === choices[1] ? 'active' : ''}" data-qid="${q.id}" data-teamid="${t.id}" data-ans="${escapeHTML(choices[1])}" title="${!isSelected ? '問題を選択すると回答できます' : ''}" ${!isSelected ? 'disabled' : ''}>${escapeHTML(choices[1])}</button>
                  </div>
                  <div class="choice4-row">
                    <button class="btn-choice btn-team-choice ${resp.answer === choices[2] ? 'active' : ''}" data-qid="${q.id}" data-teamid="${t.id}" data-ans="${escapeHTML(choices[2])}" title="${!isSelected ? '問題を選択すると回答できます' : ''}" ${!isSelected ? 'disabled' : ''}>${escapeHTML(choices[2])}</button>
                    <button class="btn-choice btn-team-choice ${resp.answer === choices[3] ? 'active' : ''}" data-qid="${q.id}" data-teamid="${t.id}" data-ans="${escapeHTML(choices[3])}" title="${!isSelected ? '問題を選択すると回答できます' : ''}" ${!isSelected ? 'disabled' : ''}>${escapeHTML(choices[3])}</button>
                  </div>
                </div>
              `;
            } else {
              answerWidgetHTML = `
                <div class="quick-choice-btns" style="flex-wrap: wrap; justify-content: center; gap: 2px;">
                  ${choices.map(c => `
                    <button class="btn-choice btn-team-choice ${resp.answer === c ? 'active' : ''}" data-qid="${q.id}" data-teamid="${t.id}" data-ans="${escapeHTML(c)}" title="${!isSelected ? '問題を選択すると回答できます' : ''}" ${!isSelected ? 'disabled' : ''}>${escapeHTML(c)}</button>
                  `).join('')}
                </div>
              `;
            }
          } else {
            const isChecked = isCorrect === true || resp.answer === '正解';
            answerWidgetHTML = `
              <div style="display:flex; align-items:center; justify-content:center; gap:4px;">
                <input type="checkbox" class="free-answer-checkbox team-free-answer-checkbox" data-qid="${q.id}" data-teamid="${t.id}" ${isChecked ? 'checked' : ''} ${!isSelected ? 'disabled' : ''}>
                ${isChecked ? '<span style="font-size:0.8rem; font-weight:700;">正解</span>' : ''}
              </div>
            `;
          }

          let penaltyWidgetHTML = '';
          if (q.hasPenalty) {
            const pPoints = Number(q.penaltyPoints) || 10;
            const committedResp = (store.publishedState && store.publishedState.responses && store.publishedState.responses[q.id] && store.publishedState.responses[q.id][repMem.id]) || {};
            const committedCount = Number(committedResp.penaltyCount) || 0;
            const draftCount = Number(resp.penaltyCount) || 0;
            const isPending = draftCount > committedCount;

            penaltyWidgetHTML = `
              <div class="penalty-widget-wrap">
                <button type="button" class="btn-penalty btn-team-penalty ${isPending ? 'pending' : ''}" data-qid="${q.id}" data-teamid="${t.id}" title="${!isSelected ? '問題を選択すると減点操作ができます' : (isPending ? '減点保留中 (クリックで取消 / OBS更新で反映)' : (draftCount > 0 ? `減点: ${draftCount}回 (-${draftCount * pPoints}pt) / クリックで追加減点` : `1回減点 (-${pPoints}pt)`))}" ${!isSelected ? 'disabled' : ''}>減点</button>
                ${draftCount > 0 ? `<span class="penalty-count-badge ${isPending ? 'pending' : ''}">×${draftCount}</span>` : ''}
              </div>
            `;
          }

          rowHTML += `
            <td class="${cellClass}" colspan="${colSpan}">
              <div class="response-cell-content">
                ${answerWidgetHTML}
                ${penaltyWidgetHTML}
              </div>
            </td>
          `;
        });

        // Unassigned Members (if any)
        if (unassignedMembers && unassignedMembers.length > 0) {
          unassignedMembers.forEach(mem => {
            const resp = qResponses[mem.id] || { answer: '', isCorrect: null, points: q.points };
            let isCorrect = resp.isCorrect;
            if (isCorrect === undefined || isCorrect === null) {
              if (resp.answer !== undefined && resp.answer !== '') {
                if (q.type === 'sort4') {
                  const cleanUserAns = String(resp.answer).replace(/[^a-dA-D]/g, '').toLowerCase();
                  const cleanCorrectAns = String(q.correctAnswer).replace(/[^a-dA-D]/g, '').toLowerCase();
                  isCorrect = (cleanUserAns.length === 4 && cleanUserAns === cleanCorrectAns);
                } else {
                  const cleanUserAns = String(resp.answer).trim().toLowerCase();
                  const cleanCorrectAns = String(q.correctAnswer).trim().toLowerCase();
                  isCorrect = (cleanUserAns === cleanCorrectAns);
                }
              } else {
                isCorrect = null;
              }
            }

            const choices = store.getQuestionChoices ? store.getQuestionChoices(q) : [];
            const isFreeAnswer = (!choices || choices.length === 0);

            let cellClass = 'response-cell';
            if (isCorrect === true) cellClass += ' cell-correct';
            else if (isCorrect === false && !isFreeAnswer) cellClass += ' cell-wrong';

            let answerWidgetHTML = '';
            if (q.type === 'sort4') {
              answerWidgetHTML = renderSortWidgetHTML(q, resp, isSelected, mem.id, false);
            } else if (choices && choices.length > 0) {
              const isMarubatsu = (choices.length === 2 && choices.includes('○') && choices.includes('✕'));
              const isChoice4 = (choices.length === 4);

              if (isMarubatsu) {
                answerWidgetHTML = `
                  <div class="quick-choice-btns">
                    <button class="btn-choice maru ${resp.answer === '○' ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="○" title="○">
                      <i class="fa-regular fa-circle"></i>
                    </button>
                    <button class="btn-choice batsu ${resp.answer === '✕' ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="✕" title="✕">
                      <i class="fa-solid fa-xmark"></i>
                    </button>
                  </div>
                `;
              } else if (isChoice4) {
                answerWidgetHTML = `
                  <div class="quick-choice-btns choice4-grid">
                    <div class="choice4-row">
                      <button class="btn-choice ${resp.answer === choices[0] ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="${escapeHTML(choices[0])}">${escapeHTML(choices[0])}</button>
                      <button class="btn-choice ${resp.answer === choices[1] ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="${escapeHTML(choices[1])}">${escapeHTML(choices[1])}</button>
                    </div>
                    <div class="choice4-row">
                      <button class="btn-choice ${resp.answer === choices[2] ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="${escapeHTML(choices[2])}">${escapeHTML(choices[2])}</button>
                      <button class="btn-choice ${resp.answer === choices[3] ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="${escapeHTML(choices[3])}">${escapeHTML(choices[3])}</button>
                    </div>
                  </div>
                `;
              } else {
                answerWidgetHTML = `
                  <div class="quick-choice-btns" style="flex-wrap: wrap; justify-content: center; gap: 2px;">
                    ${choices.map(c => `
                      <button class="btn-choice ${resp.answer === c ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="${escapeHTML(c)}">${escapeHTML(c)}</button>
                    `).join('')}
                  </div>
                `;
              }
            } else {
              const isChecked = isCorrect === true || resp.answer === '正解';
              answerWidgetHTML = `
                <div style="display:flex; align-items:center; justify-content:center; gap:4px;">
                  <input type="checkbox" class="free-answer-checkbox" data-qid="${q.id}" data-mid="${mem.id}" ${isChecked ? 'checked' : ''}>
                  ${isChecked ? '<span style="font-size:0.8rem; font-weight:700;">正解</span>' : ''}
                </div>
              `;
            }

            let penaltyWidgetHTML = '';
            if (q.hasPenalty) {
              const pPoints = Number(q.penaltyPoints) || 10;
              const committedResp = (store.publishedState && store.publishedState.responses && store.publishedState.responses[q.id] && store.publishedState.responses[q.id][mem.id]) || {};
              const committedCount = Number(committedResp.penaltyCount) || 0;
              const draftCount = Number(resp.penaltyCount) || 0;
              const isPending = draftCount > committedCount;

              penaltyWidgetHTML = `
                <div class="penalty-widget-wrap">
                  <button type="button" class="btn-penalty ${isPending ? 'pending' : ''}" data-qid="${q.id}" data-mid="${mem.id}" title="${isPending ? '減点保留中 (クリックで取消 / OBS更新で反映)' : (draftCount > 0 ? `減点: ${draftCount}回 (-${draftCount * pPoints}pt) / クリックで追加減点` : `1回減点 (-${pPoints}pt)`)}">減点</button>
                  ${draftCount > 0 ? `<span class="penalty-count-badge ${isPending ? 'pending' : ''}">×${draftCount}</span>` : ''}
                </div>
              `;
            }

            rowHTML += `
              <td class="${cellClass}">
                <div class="response-cell-content">
                  ${answerWidgetHTML}
                  ${penaltyWidgetHTML}
                </div>
              </td>
            `;
          });
        }
      } else {
        // Individual Question: Render individual member cells
        sortedMembers.forEach(mem => {
          const resp = qResponses[mem.id] || { answer: '', isCorrect: null, points: q.points };
          
          let isCorrect = resp.isCorrect;
          if (isCorrect === undefined || isCorrect === null) {
            if (resp.answer !== undefined && resp.answer !== '') {
              if (q.type === 'sort4') {
                const cleanUserAns = String(resp.answer).replace(/[^a-dA-D]/g, '').toLowerCase();
                const cleanCorrectAns = String(q.correctAnswer).replace(/[^a-dA-D]/g, '').toLowerCase();
                isCorrect = (cleanUserAns.length === 4 && cleanUserAns === cleanCorrectAns);
              } else {
                const cleanUserAns = String(resp.answer).trim().toLowerCase();
                const cleanCorrectAns = String(q.correctAnswer).trim().toLowerCase();
                isCorrect = (cleanUserAns === cleanCorrectAns);
              }
            } else {
              isCorrect = null;
            }
          }

          const choices = store.getQuestionChoices ? store.getQuestionChoices(q) : [];
          const isFreeAnswer = (!choices || choices.length === 0);

          let cellClass = 'response-cell';
          if (isCorrect === true) {
            cellClass += ' cell-correct';
          } else if (isCorrect === false && !isFreeAnswer) {
            cellClass += ' cell-wrong';
          }

          let answerWidgetHTML = '';

          if (q.type === 'sort4') {
            answerWidgetHTML = renderSortWidgetHTML(q, resp, isSelected, mem.id, false);
          } else if (choices && choices.length > 0) {
            const isMarubatsu = (choices.length === 2 && choices.includes('○') && choices.includes('✕'));
            const isChoice4 = (choices.length === 4);

            if (isMarubatsu) {
              answerWidgetHTML = `
                <div class="quick-choice-btns">
                  <button class="btn-choice maru ${resp.answer === '○' ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="○" title="${!isSelected ? '問題を選択すると回答できます' : '○'}" ${!isSelected ? 'disabled' : ''}>
                    <i class="fa-regular fa-circle"></i>
                  </button>
                  <button class="btn-choice batsu ${resp.answer === '✕' ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="✕" title="${!isSelected ? '問題を選択すると回答できます' : '✕'}" ${!isSelected ? 'disabled' : ''}>
                    <i class="fa-solid fa-xmark"></i>
                  </button>
                </div>
              `;
            } else if (isChoice4) {
              answerWidgetHTML = `
                <div class="quick-choice-btns choice4-grid">
                  <div class="choice4-row">
                    <button class="btn-choice ${resp.answer === choices[0] ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="${escapeHTML(choices[0])}" title="${!isSelected ? '問題を選択すると回答できます' : ''}" ${!isSelected ? 'disabled' : ''}>${escapeHTML(choices[0])}</button>
                    <button class="btn-choice ${resp.answer === choices[1] ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="${escapeHTML(choices[1])}" title="${!isSelected ? '問題を選択すると回答できます' : ''}" ${!isSelected ? 'disabled' : ''}>${escapeHTML(choices[1])}</button>
                  </div>
                  <div class="choice4-row">
                    <button class="btn-choice ${resp.answer === choices[2] ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="${escapeHTML(choices[2])}" title="${!isSelected ? '問題を選択すると回答できます' : ''}" ${!isSelected ? 'disabled' : ''}>${escapeHTML(choices[2])}</button>
                    <button class="btn-choice ${resp.answer === choices[3] ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="${escapeHTML(choices[3])}" title="${!isSelected ? '問題を選択すると回答できます' : ''}" ${!isSelected ? 'disabled' : ''}>${escapeHTML(choices[3])}</button>
                  </div>
                </div>
              `;
            } else {
              answerWidgetHTML = `
                <div class="quick-choice-btns" style="flex-wrap: wrap; justify-content: center; gap: 2px;">
                  ${choices.map(c => `
                    <button class="btn-choice ${resp.answer === c ? 'active' : ''}" data-qid="${q.id}" data-mid="${mem.id}" data-ans="${escapeHTML(c)}" title="${!isSelected ? '問題を選択すると回答できます' : ''}" ${!isSelected ? 'disabled' : ''}>${escapeHTML(c)}</button>
                  `).join('')}
                </div>
              `;
            }
          } else {
            const isChecked = isCorrect === true || resp.answer === '正解';
            answerWidgetHTML = `
              <div style="display:flex; align-items:center; justify-content:center; gap:4px;">
                <input type="checkbox" class="free-answer-checkbox" data-qid="${q.id}" data-mid="${mem.id}" ${isChecked ? 'checked' : ''} ${!isSelected ? 'disabled' : ''}>
                ${isChecked ? '<span style="font-size:0.8rem; font-weight:700;">正解</span>' : ''}
              </div>
            `;
          }

          let penaltyWidgetHTML = '';
          if (q.hasPenalty) {
            const pPoints = Number(q.penaltyPoints) || 10;
            const committedResp = (store.publishedState && store.publishedState.responses && store.publishedState.responses[q.id] && store.publishedState.responses[q.id][mem.id]) || {};
            const committedCount = Number(committedResp.penaltyCount) || 0;
            const draftCount = Number(resp.penaltyCount) || 0;
            const isPending = draftCount > committedCount;

            penaltyWidgetHTML = `
              <div class="penalty-widget-wrap">
                <button type="button" class="btn-penalty ${isPending ? 'pending' : ''}" data-qid="${q.id}" data-mid="${mem.id}" title="${!isSelected ? '問題を選択すると減点操作ができます' : (isPending ? '減点保留中 (クリックで取消 / OBS更新で反映)' : (draftCount > 0 ? `減点: ${draftCount}回 (-${draftCount * pPoints}pt) / クリックで追加減点` : `1回減点 (-${pPoints}pt)`))}" ${!isSelected ? 'disabled' : ''}>減点</button>
                ${draftCount > 0 ? `<span class="penalty-count-badge ${isPending ? 'pending' : ''}">×${draftCount}</span>` : ''}
              </div>
            `;
          }

          rowHTML += `
            <td class="${cellClass}">
              <div class="response-cell-content">
                ${answerWidgetHTML}
                ${penaltyWidgetHTML}
              </div>
            </td>
          `;
        });
      }

      tr.innerHTML = rowHTML;
      matrixTbody.appendChild(tr);
    });

    bindMatrixEvents();
  }

  window.selectQuestionRow = (qId) => {
    selectedQuestionId = qId;
    store.setCurrentQuestion(qId);
    renderAll();
    scrollToQuestionCard(qId);
  };

  function scrollToQuestionCard(qId) {
    if (!qId) return;
    const container = document.getElementById('questionsListContainer');
    const card = document.getElementById(`q-card-${qId}`);
    if (container && card) {
      const containerRect = container.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      const targetScroll = container.scrollTop + (cardRect.top - containerRect.top) - 10;
      container.scrollTo({
        top: Math.max(0, targetScroll),
        behavior: 'smooth'
      });
    }
  }

  function bindMatrixEvents() {
    document.querySelectorAll('.btn-choice:not(.btn-sort-choice):not(.btn-team-sort-choice)').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const qId = btn.getAttribute('data-qid');
        if (qId !== selectedQuestionId) {
          window.selectQuestionRow(qId);
          return;
        }
        const memId = btn.getAttribute('data-mid');
        const ans = btn.getAttribute('data-ans');
        
        const qResponses = store.state.responses[qId] || {};
        const currentAns = qResponses[memId]?.answer;
        const newAns = (currentAns === ans) ? '' : ans;
        
        store.setMemberResponse(qId, memId, newAns);
        renderAll();
      });
    });

    document.querySelectorAll('.free-answer-checkbox').forEach(cb => {
      cb.addEventListener('change', (e) => {
        e.stopPropagation();
        const qId = cb.getAttribute('data-qid');
        if (qId !== selectedQuestionId) {
          window.selectQuestionRow(qId);
          return;
        }
        const memId = cb.getAttribute('data-mid');
        const isChecked = cb.checked;

        if (isChecked) {
          store.setMemberResponse(qId, memId, '正解', true);
        } else {
          store.setMemberResponse(qId, memId, '', false);
        }
        renderAll();
      });
    });

    // Merged Team Cell Event Handlers
    document.querySelectorAll('.btn-team-choice:not(.btn-team-sort-choice)').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const qId = btn.getAttribute('data-qid');
        if (qId !== selectedQuestionId) {
          window.selectQuestionRow(qId);
          return;
        }
        const teamId = btn.getAttribute('data-teamid');
        const ans = btn.getAttribute('data-ans');
        
        const tMembers = store.state.members.filter(m => m.teamId === teamId);
        const repMem = tMembers[0];
        const qResponses = store.state.responses[qId] || {};
        const currentAns = repMem ? qResponses[repMem.id]?.answer : '';
        const newAns = (currentAns === ans) ? '' : ans;
        
        tMembers.forEach(mem => {
          store.setMemberResponse(qId, mem.id, newAns);
        });
        renderAll();
      });
    });

    document.querySelectorAll('.team-free-answer-checkbox').forEach(cb => {
      cb.addEventListener('change', (e) => {
        e.stopPropagation();
        const qId = cb.getAttribute('data-qid');
        if (qId !== selectedQuestionId) {
          window.selectQuestionRow(qId);
          return;
        }
        const teamId = cb.getAttribute('data-teamid');
        const isChecked = cb.checked;
        const tMembers = store.state.members.filter(m => m.teamId === teamId);

        tMembers.forEach(mem => {
          if (isChecked) {
            store.setMemberResponse(qId, mem.id, '正解', true);
          } else {
            store.setMemberResponse(qId, mem.id, '', false);
          }
        });
        renderAll();
      });
    });

    // Penalty Button Event Handlers
    document.querySelectorAll('.btn-penalty:not(.btn-team-penalty)').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const qId = btn.getAttribute('data-qid');
        if (qId !== selectedQuestionId) {
          window.selectQuestionRow(qId);
          return;
        }
        const memId = btn.getAttribute('data-mid');
        store.toggleMemberPenalty(qId, memId);
        renderAll();
      });
    });

    document.querySelectorAll('.btn-team-penalty').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const qId = btn.getAttribute('data-qid');
        if (qId !== selectedQuestionId) {
          window.selectQuestionRow(qId);
          return;
        }
        const teamId = btn.getAttribute('data-teamid');
        store.toggleTeamPenalty(qId, teamId);
        renderAll();
      });
    });

    // Sort Choice Click Handlers (Individual)
    document.querySelectorAll('.btn-sort-choice:not(.btn-team-sort-choice)').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const qId = btn.getAttribute('data-qid');
        if (qId !== selectedQuestionId) {
          window.selectQuestionRow(qId);
          return;
        }
        const memId = btn.getAttribute('data-mid');
        const letter = btn.getAttribute('data-letter');
        
        const qResponses = store.state.responses[qId] || {};
        const currentAns = qResponses[memId]?.answer || '';
        let seq = currentAns.replace(/[^A-D]/gi, '').toUpperCase().split('').filter(Boolean);
        
        if (seq.includes(letter)) {
          seq = seq.filter(l => l !== letter);
        } else if (seq.length < 4) {
          seq.push(letter);
        }
        
        const newAns = seq.length > 0 ? seq.join('→') : '';
        store.setMemberResponse(qId, memId, newAns);
        renderAll();
      });
    });

    // Sort Clear Click Handlers (Individual)
    document.querySelectorAll('.btn-sort-clear:not(.btn-team-sort-clear)').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const qId = btn.getAttribute('data-qid');
        if (qId !== selectedQuestionId) {
          window.selectQuestionRow(qId);
          return;
        }
        const memId = btn.getAttribute('data-mid');
        store.setMemberResponse(qId, memId, '');
        renderAll();
      });
    });

    // Sort Choice Click Handlers (Team)
    document.querySelectorAll('.btn-team-sort-choice').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const qId = btn.getAttribute('data-qid');
        if (qId !== selectedQuestionId) {
          window.selectQuestionRow(qId);
          return;
        }
        const teamId = btn.getAttribute('data-teamid');
        const letter = btn.getAttribute('data-letter');
        const tMembers = store.state.members.filter(m => m.teamId === teamId);
        const repMem = tMembers[0];
        
        const qResponses = store.state.responses[qId] || {};
        const currentAns = repMem ? (qResponses[repMem.id]?.answer || '') : '';
        let seq = currentAns.replace(/[^A-D]/gi, '').toUpperCase().split('').filter(Boolean);
        
        if (seq.includes(letter)) {
          seq = seq.filter(l => l !== letter);
        } else if (seq.length < 4) {
          seq.push(letter);
        }
        
        const newAns = seq.length > 0 ? seq.join('→') : '';
        tMembers.forEach(mem => {
          store.setMemberResponse(qId, mem.id, newAns);
        });
        renderAll();
      });
    });

    // Sort Clear Click Handlers (Team)
    document.querySelectorAll('.btn-team-sort-clear').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const qId = btn.getAttribute('data-qid');
        if (qId !== selectedQuestionId) {
          window.selectQuestionRow(qId);
          return;
        }
        const teamId = btn.getAttribute('data-teamid');
        const tMembers = store.state.members.filter(m => m.teamId === teamId);
        tMembers.forEach(mem => {
          store.setMemberResponse(qId, mem.id, '');
        });
        renderAll();
      });
    });
  }

  function renderSortWidgetHTML(q, resp, isSelected, targetId, isTeam = false) {
    const rawAns = resp.answer || '';
    const seq = rawAns.replace(/[^A-D]/gi, '').toUpperCase().split('');
    const dataAttr = isTeam ? `data-teamid="${targetId}"` : `data-mid="${targetId}"`;
    const btnClassPrefix = isTeam ? 'btn-team-sort-choice' : 'btn-sort-choice';

    return `
      <div class="sort-single-row-widget">
        ${['A', 'B', 'C', 'D'].map(l => {
          const idx = seq.indexOf(l);
          const isActive = (idx !== -1);
          const orderNum = isActive ? (idx + 1) : '';
          return `
            <div class="sort-choice-item">
              <span class="sort-order-num ${isActive ? 'active' : ''}">${orderNum || '&nbsp;'}</span>
              <button type="button" class="btn-choice ${btnClassPrefix} ${isActive ? 'active' : ''}" data-qid="${q.id}" ${dataAttr} data-letter="${l}" title="${!isSelected ? '問題を選択すると回答できます' : `${l} (クリックで順序選択/解除)`}" ${!isSelected ? 'disabled' : ''}>
                ${l}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }


  // --- TAB 1: QUESTION LIST & INLINE EDITORS ---
  function renderQuestionList() {
    const container = document.getElementById('questionsListContainer');
    if (!container) return;

    const questions = store.state.questions || [];
    if (questions.length === 0) {
      container.innerHTML = '<div style="text-align:center; padding:20px; color:var(--text-sub);">問題が登録されていません。新規問題を追加してください。</div>';
      return;
    }

    container.innerHTML = questions.map((q, index) => {
      const isSelected = (q.id === selectedQuestionId);
      const isFirst = index === 0;
      const isLast = index === questions.length - 1;

      return `
        <div class="question-editor-card question-draggable-card ${isSelected ? 'selected-card' : ''}" id="q-card-${q.id}" data-qid="${q.id}" draggable="true" onclick="window.selectQuestionRow('${q.id}')">
          <form class="q-card-form" data-qid="${q.id}" onclick="event.stopPropagation();" onsubmit="window.saveQuestionCard(event, '${q.id}')">
            <!-- Row 1: 番号, 対象 (個人/チーム), ポイント (1:1:1 Equal Split) -->
            <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; align-items: center; margin-bottom: 8px;">
              <div style="display: flex; align-items: center; gap: 4px; width: 100%;">
                <label style="margin:0; white-space:nowrap; font-weight:700; font-size:0.8rem; color:var(--text-sub);">番号:</label>
                <input type="text" id="qTitle_${q.id}" value="${escapeHTML(q.title || '')}" required onchange="window.saveQuestionCardDirect('${q.id}')" style="flex:1; width:100%; min-width:0;">
              </div>
              <div style="display: flex; align-items: center; width: 100%;">
                <select id="qTargetScope_${q.id}" onchange="window.saveQuestionCardDirect('${q.id}')" style="width: 100%; padding: 4px 6px; font-size: 0.78rem; font-weight: 700; border-radius: var(--radius-sm); border: 1px solid var(--border-color);">
                  <option value="individual" ${q.targetScope !== 'team' ? 'selected' : ''}>個人</option>
                  <option value="team" ${q.targetScope === 'team' ? 'selected' : ''}>チーム</option>
                </select>
              </div>
              <div style="display: flex; align-items: center; gap: 4px; width: 100%;">
                <input type="number" id="qPoints_${q.id}" value="${q.points || 10}" min="0" step="5" required onchange="window.saveQuestionCardDirect('${q.id}')" style="flex:1; width:100%; min-width:0; text-align:right;">
                <span style="font-size:0.85rem; font-weight:700; color:var(--text-sub);">pt</span>
              </div>
            </div>

            <!-- Row 2: 問題文 -->
            <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 8px;">
              <label style="margin:0; white-space:nowrap; font-weight:700; font-size:0.8rem; color:var(--text-sub);">問題:</label>
              <input type="text" id="qText_${q.id}" value="${escapeHTML(q.text || '')}" placeholder="問題文を入力..." required onchange="window.saveQuestionCardDirect('${q.id}')" style="flex:1;">
            </div>

            <!-- Row 3: 種類 & 正解 -->
            <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 8px;">
              <div style="display: flex; align-items: center; gap: 6px; flex: 1;">
                <label style="margin:0; white-space:nowrap; font-weight:700; font-size:0.8rem; color:var(--text-sub);">種類:</label>
                <select id="qType_${q.id}" onchange="window.onQuestionTypeChange('${q.id}')" style="flex:1;">
                  ${(store.getQuestionTypes ? store.getQuestionTypes() : []).map(t => `
                    <option value="${t.id}" ${q.type === t.id ? 'selected' : ''}>${escapeHTML(t.name)}</option>
                  `).join('')}
                </select>
              </div>
              <div style="display: flex; align-items: center; gap: 6px; flex: 1;">
                <label style="margin:0; white-space:nowrap; font-weight:700; font-size:0.8rem; color:var(--text-sub);">正解:</label>
                ${renderCorrectAnswerWidgetHTML(q)}
              </div>
            </div>

            <!-- Row 4: ドラッグハンドル & ▲▼移動 & 減点設定 & 削除 & 保存ボタン -->
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 6px;">
              <div style="display: flex; align-items: center; gap: 4px;">
                <i class="fa-solid fa-grip-vertical drag-handle question-drag-handle" style="cursor:grab; color:var(--text-muted); font-size:0.95rem; padding: 2px 4px;" title="ドラッグして並び替え"></i>
                <button type="button" class="btn btn-secondary" onclick="window.moveQuestion('${q.id}', -1)" style="padding: 3px 8px; font-size: 0.72rem; line-height: 1; ${isFirst ? 'opacity:0.35; cursor:not-allowed;' : ''}" title="上に移動" ${isFirst ? 'disabled' : ''}>
                  ▲
                </button>
                <button type="button" class="btn btn-secondary" onclick="window.moveQuestion('${q.id}', 1)" style="padding: 3px 8px; font-size: 0.72rem; line-height: 1; ${isLast ? 'opacity:0.35; cursor:not-allowed;' : ''}" title="下に移動" ${isLast ? 'disabled' : ''}>
                  ▼
                </button>
              </div>
              <div style="display: flex; align-items: center; gap: 6px;">
                ${q.hasPenalty ? `
                  <div style="display: flex; align-items: center; gap: 2px;">
                    <input type="number" id="qPenaltyPoints_${q.id}" value="${q.penaltyPoints !== undefined ? q.penaltyPoints : 10}" step="any" onchange="window.saveQuestionCardDirect('${q.id}')" style="width: 48px; text-align: right; font-size: 0.78rem; padding: 2px 4px;">
                    <span style="font-size: 0.75rem; font-weight: 700; color: var(--text-sub);">pt</span>
                  </div>
                ` : ''}
                <button type="button" class="btn ${q.hasPenalty ? 'btn-penalty-active' : 'btn-secondary'}" onclick="window.toggleQuestionPenalty('${q.id}')" style="padding: 4px 10px; font-size: 0.78rem;" title="${q.hasPenalty ? '減点有効 (クリックで無効化)' : '減点を有効化'}">
                  減点
                </button>
                <button type="button" class="btn btn-danger" onclick="window.deleteQuestionCard('${q.id}')" style="padding: 4px 10px; font-size: 0.78rem;" title="削除">
                  <i class="fa-solid fa-trash-can"></i> 削除
                </button>
              </div>
            </div>
          </form>
        </div>
      `;
    }).join('');

    bindQuestionDragAndDropEvents();
  }

  function bindQuestionDragAndDropEvents() {
    const draggables = document.querySelectorAll('.question-draggable-card');

    draggables.forEach(card => {
      card.addEventListener('dragstart', (e) => {
        const targetTag = e.target.tagName?.toLowerCase();
        if (targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select' || targetTag === 'button') {
          e.preventDefault();
          return;
        }

        draggedQuestionId = card.getAttribute('data-qid');
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', draggedQuestionId);
      });

      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        card.classList.add('drag-over');
      });

      card.addEventListener('dragleave', () => {
        card.classList.remove('drag-over');
      });

      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-over');
        const targetId = card.getAttribute('data-qid');
        if (draggedQuestionId && targetId && draggedQuestionId !== targetId) {
          store.reorderQuestions(draggedQuestionId, targetId);
          renderAll();
        }
      });

      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        card.classList.remove('drag-over');
        draggedQuestionId = null;
      });
    });
  }

  function renderCorrectAnswerWidgetHTML(q) {
    if (q.type === 'sort4') {
      const currentAns = q.correctAnswer || 'A,B,C,D';
      return `
        <input type="text" id="qCorrect_${q.id}" value="${escapeHTML(currentAns)}" placeholder="例: B,C,A,D" onchange="window.saveQuestionCardDirect('${q.id}')" style="flex:1; font-weight:700; text-align:center;">
      `;
    }
    const choices = store.getQuestionChoices ? store.getQuestionChoices(q) : [];

    if (choices && choices.length > 0) {
      return `
        <select id="qCorrect_${q.id}" onchange="window.saveQuestionCardDirect('${q.id}')" style="flex:1;">
          ${choices.map(opt => `
            <option value="${escapeHTML(opt)}" ${opt === q.correctAnswer ? 'selected' : ''}>${escapeHTML(opt)}</option>
          `).join('')}
        </select>
      `;
    } else {
      return `
        <input type="text" id="qCorrect_${q.id}" value="${escapeHTML(q.correctAnswer || '')}" placeholder="例: 東京" onchange="window.saveQuestionCardDirect('${q.id}')" style="flex:1;">
      `;
    }
  }

  window.onQuestionTypeChange = function(qId) {
    const typeSelect = document.getElementById(`qType_${qId}`);
    if (!typeSelect) return;
    const newType = typeSelect.value;
    const types = store.getQuestionTypes ? store.getQuestionTypes() : [];
    const typeObj = types.find(t => t.id === newType);
    const newChoices = typeObj ? [...(typeObj.choices || [])] : [];
    let defaultAns = newChoices[0] || '';
    if (newType === 'marubatsu' && newChoices.length === 0) {
      newChoices.push('○', '✕');
      defaultAns = '○';
    } else if (newType === 'choice3' && newChoices.length === 0) {
      newChoices.push('A', 'B', 'C');
      defaultAns = 'A';
    } else if (newType === 'choice4' && newChoices.length === 0) {
      newChoices.push('A', 'B', 'C', 'D');
      defaultAns = 'A';
    } else if (newType === 'sort4') {
      if (newChoices.length === 0) newChoices.push('A', 'B', 'C', 'D');
      defaultAns = 'A,B,C,D';
    } else if (newType === 'free') {
      defaultAns = '';
    }
    
    store.updateQuestion(qId, { type: newType, choices: newChoices, correctAnswer: defaultAns });
    renderAll();
  };

  window.toggleQuestionPenalty = function(qId) {
    const q = store.state.questions.find(item => item.id === qId);
    if (!q) return;
    const newHasPenalty = !q.hasPenalty;
    const penaltyPointsEl = document.getElementById(`qPenaltyPoints_${qId}`);
    const penaltyPoints = penaltyPointsEl && penaltyPointsEl.value !== '' && !isNaN(Number(penaltyPointsEl.value))
      ? Number(penaltyPointsEl.value)
      : (q.penaltyPoints !== undefined ? q.penaltyPoints : 10);
    store.updateQuestion(qId, { hasPenalty: newHasPenalty, penaltyPoints });
    renderAll();
  };

  window.saveQuestionCard = function(e, qId) {
    if (e) e.preventDefault();
    window.saveQuestionCardDirect(qId);
  };

  window.saveQuestionCardDirect = function(qId) {
    const titleEl = document.getElementById(`qTitle_${qId}`);
    const targetScopeEl = document.getElementById(`qTargetScope_${qId}`);
    const pointsEl = document.getElementById(`qPoints_${qId}`);
    const textEl = document.getElementById(`qText_${qId}`);
    const typeEl = document.getElementById(`qType_${qId}`);
    const correctEl = document.getElementById(`qCorrect_${qId}`);
    const penaltyPointsEl = document.getElementById(`qPenaltyPoints_${qId}`);

    const q = store.state.questions.find(item => item.id === qId);
    if (!titleEl || !textEl || !q) return;

    const title = titleEl.value.trim();
    const targetScope = targetScopeEl ? targetScopeEl.value : 'individual';
    const points = Number(pointsEl.value) || 10;
    const text = textEl.value.trim();
    const type = typeEl ? typeEl.value : (q.type || 'marubatsu');
    const correctAnswer = correctEl ? correctEl.value.trim() : '';
    const hasPenalty = !!q.hasPenalty;
    const penaltyPoints = penaltyPointsEl && penaltyPointsEl.value !== '' && !isNaN(Number(penaltyPointsEl.value))
      ? Number(penaltyPointsEl.value)
      : (q.penaltyPoints !== undefined ? q.penaltyPoints : 10);

    let choices = q.choices;
    if (type !== q.type) {
      const types = store.getQuestionTypes ? store.getQuestionTypes() : [];
      const typeObj = types.find(t => t.id === type);
      choices = typeObj ? [...(typeObj.choices || [])] : [];
    }

    if (title && text) {
      store.updateQuestion(qId, { title, targetScope, points, text, type, choices, correctAnswer, hasPenalty, penaltyPoints });
      renderAll();
    }
  };

  window.moveQuestion = function(qId, direction) {
    const questions = store.state.questions || [];
    const index = questions.findIndex(q => q.id === qId);
    if (index === -1) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= questions.length) return;

    const targetId = questions[targetIndex].id;
    store.reorderQuestions(qId, targetId);
    renderAll();
  };

  window.deleteQuestionCard = function(qId) {
    if (confirm('この問題を削除しますか？')) {
      store.deleteQuestion(qId);
      if (selectedQuestionId === qId) {
        selectedQuestionId = store.state.questions[0]?.id || null;
      }
      renderAll();
    }
  };

  if (btnNewQuestion) {
    btnNewQuestion.addEventListener('click', () => {
      const count = store.state.questions.length + 1;
      const newId = store.addQuestion(`第${count}問`, '新しい問題文を入力してください。', 'marubatsu', ['○', '✕'], '○', 10, 'individual', false, 10);
      selectedQuestionId = newId;
      renderAll();
      setTimeout(() => {
        scrollToQuestionCard(newId);
      }, 50);
    });
  }


  // --- TAB 2: TEAMS & MEMBERS SECTION ---
  function renderTeamsSection() {
    teamsListContainer.innerHTML = '';
    store.state.teams.forEach(team => {
      const row = document.createElement('div');
      row.className = 'item-row team-draggable-row';
      row.setAttribute('draggable', 'true');
      row.setAttribute('data-tid', team.id);

      row.innerHTML = `
        <div class="item-left">
          <i class="fa-solid fa-grip-vertical drag-handle"></i>
          <span class="color-dot" style="background:${team.color}"></span>
          <strong>${escapeHTML(team.name)}</strong>
        </div>
        <div style="display:flex; gap:4px; align-items:center;">
          <!-- 補正 (手動得点調整: 将来必要になった際に display:flex で再表示可能) -->
          <label style="display:none; align-items:center; gap:3px; font-size:0.72rem; color:var(--text-sub);" title="このチームの得点に直接加算・減算します。OBS画面を更新するまで送出されません。">
            補正
            <input class="team-manual-adjustment" data-id="${team.id}" type="number" step="any" value="${Number(store.state.manualAdjustments?.[team.id]) || ''}" placeholder="0" style="width:54px; padding:2px 4px; text-align:right;">
          </label>
          <button class="btn btn-secondary btn-edit-team" data-id="${team.id}" style="padding:2px 6px; font-size:0.75rem;"><i class="fa-solid fa-pen"></i> 編集</button>
          <button class="btn btn-danger btn-del-team" data-id="${team.id}" style="padding:2px 6px; font-size:0.75rem;"><i class="fa-solid fa-xmark"></i></button>
        </div>
      `;
      teamsListContainer.appendChild(row);
    });

    bindTeamDragAndDropEvents();

    document.querySelectorAll('.btn-edit-team').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const team = store.state.teams.find(t => t.id === id);
        if (team) {
          editTeamIdInput.value = team.id;
          teamNameInput.value = team.name;
          teamColorInput.value = team.color || '#3b82f6';
          btnSaveTeam.textContent = '更新';
          btnCancelEditTeam.style.display = 'inline-flex';
          teamFormSummary.innerHTML = `<i class="fa-solid fa-pen-to-square"></i> チームの編集 (${escapeHTML(team.name)})`;
        }
      });
    });

    document.querySelectorAll('.btn-del-team').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        if (confirm('チームを削除しますか？ (所属メンバーは「未所属 (-)」にリセットされます)')) {
          store.deleteTeam(id);
          resetTeamForm();
          renderAll();
        }
      });
    });

    document.querySelectorAll('.team-manual-adjustment').forEach(input => {
      input.addEventListener('change', () => {
        store.setTeamManualAdjustment(input.getAttribute('data-id'), input.value);
        renderAll();
      });
    });

    memberTeamSelect.innerHTML = '<option value="">- (未所属)</option>';
    store.state.teams.forEach(team => {
      const opt = document.createElement('option');
      opt.value = team.id;
      opt.textContent = team.name;
      memberTeamSelect.appendChild(opt);
    });
  }

  function bindTeamDragAndDropEvents() {
    const draggables = document.querySelectorAll('.team-draggable-row');

    draggables.forEach(row => {
      row.addEventListener('dragstart', (e) => {
        draggedTeamId = row.getAttribute('data-tid');
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', draggedTeamId);
      });

      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        row.classList.add('drag-over');
      });

      row.addEventListener('dragleave', () => {
        row.classList.remove('drag-over');
      });

      row.addEventListener('drop', (e) => {
        e.preventDefault();
        row.classList.remove('drag-over');
        const targetId = row.getAttribute('data-tid');
        if (draggedTeamId && targetId && draggedTeamId !== targetId) {
          store.reorderTeams(draggedTeamId, targetId);
          renderAll();
        }
      });

      row.addEventListener('dragend', () => {
        row.classList.remove('dragging');
        row.classList.remove('drag-over');
        draggedTeamId = null;
      });
    });
  }

  function renderMembersSection() {
    membersListContainer.innerHTML = '';

    store.state.teams.forEach(team => {
      const teamMembers = store.state.members.filter(m => m.teamId === team.id);
      if (teamMembers.length > 0) {
        const teamDivider = document.createElement('div');
        teamDivider.style.cssText = `
          font-size: 0.78rem;
          font-weight: 800;
          color: ${team.color || '#3b82f6'};
          background: #f1f5f9;
          padding: 4px 8px;
          border-radius: 4px;
          margin-top: 6px;
          margin-bottom: 2px;
          display: flex;
          align-items: center;
          gap: 6px;
        `;
        teamDivider.innerHTML = `<span class="color-dot" style="background:${team.color || '#3b82f6'}"></span> ${escapeHTML(team.name)} (${teamMembers.length}名) <small style="color:var(--text-sub); font-weight:normal; margin-left:auto;">ドラッグで並び替え</small>`;
        membersListContainer.appendChild(teamDivider);

        teamMembers.forEach(mem => {
          const row = document.createElement('div');
          row.className = 'item-row member-draggable-row';
          row.setAttribute('draggable', 'true');
          row.setAttribute('data-mid', mem.id);

          const crownHTML = mem.isLeader ? `<i class="fa-solid fa-crown" title="チームリーダー" style="color:#f59e0b; margin-left:4px; font-size:0.8rem;"></i>` : '';
          row.innerHTML = `
            <div class="item-left">
              <i class="fa-solid fa-grip-vertical drag-handle"></i>
              <span><b>${escapeHTML(mem.name)}</b>${crownHTML}</span>
            </div>
            <div style="display:flex; gap:4px;">
              <button class="btn btn-secondary btn-edit-member" data-id="${mem.id}" style="padding:2px 6px; font-size:0.75rem;"><i class="fa-solid fa-pen"></i> 編集</button>
              <button class="btn btn-danger btn-del-member" data-id="${mem.id}" style="padding:2px 6px; font-size:0.75rem;"><i class="fa-solid fa-xmark"></i></button>
            </div>
          `;
          membersListContainer.appendChild(row);
        });
      }
    });

    const unassigned = store.state.members.filter(m => !m.teamId || !store.state.teams.some(t => t.id === m.teamId));
    if (unassigned.length > 0) {
      const unassignedDivider = document.createElement('div');
      unassignedDivider.style.cssText = `
        font-size: 0.78rem; font-weight: 800; color: var(--text-sub); background: #f1f5f9; padding: 4px 8px; border-radius: 4px; margin-top: 6px; margin-bottom: 2px;
      `;
      unassignedDivider.textContent = '未所属メンバー (-)';
      membersListContainer.appendChild(unassignedDivider);

      unassigned.forEach(mem => {
        const row = document.createElement('div');
        row.className = 'item-row member-draggable-row';
        row.setAttribute('draggable', 'true');
        row.setAttribute('data-mid', mem.id);

        const crownHTML = mem.isLeader ? `<i class="fa-solid fa-crown" title="チームリーダー" style="color:#f59e0b; margin-left:4px; font-size:0.8rem;"></i>` : '';
        row.innerHTML = `
          <div class="item-left">
            <i class="fa-solid fa-grip-vertical drag-handle"></i>
            <span><b>${escapeHTML(mem.name)}</b>${crownHTML}</span>
          </div>
          <div style="display:flex; gap:4px;">
            <button class="btn btn-secondary btn-edit-member" data-id="${mem.id}" style="padding:2px 6px; font-size:0.75rem;"><i class="fa-solid fa-pen"></i> 編集</button>
            <button class="btn btn-danger btn-del-member" data-id="${mem.id}" style="padding:2px 6px; font-size:0.75rem;"><i class="fa-solid fa-xmark"></i></button>
          </div>
        `;
        membersListContainer.appendChild(row);
      });
    }

    bindMemberDragAndDropEvents();

    document.querySelectorAll('.btn-edit-member').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const mem = store.state.members.find(m => m.id === id);
        if (mem) {
          editMemberIdInput.value = mem.id;
          memberNameInput.value = mem.name;
          if (memberAvatarInput) memberAvatarInput.value = mem.avatar || 'fa-user';
          if (memberIsLeaderInput) memberIsLeaderInput.checked = !!mem.isLeader;
          memberTeamSelect.value = mem.teamId || '';
          btnSaveMember.textContent = '更新';
          btnCancelEditMember.style.display = 'inline-flex';
          memberFormSummary.innerHTML = `<i class="fa-solid fa-pen-to-square"></i> 参加者の編集 (${escapeHTML(mem.name)})`;
        }
      });
    });

    document.querySelectorAll('.btn-del-member').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        if (confirm('参加者を削除しますか？')) {
          store.deleteMember(id);
          resetMemberForm();
          renderAll();
        }
      });
    });
  }

  function bindMemberDragAndDropEvents() {
    const draggables = document.querySelectorAll('.member-draggable-row');

    draggables.forEach(row => {
      row.addEventListener('dragstart', (e) => {
        draggedMemberId = row.getAttribute('data-mid');
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', draggedMemberId);
      });

      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        row.classList.add('drag-over');
      });

      row.addEventListener('dragleave', () => {
        row.classList.remove('drag-over');
      });

      row.addEventListener('drop', (e) => {
        e.preventDefault();
        row.classList.remove('drag-over');
        const targetId = row.getAttribute('data-mid');
        if (draggedMemberId && targetId && draggedMemberId !== targetId) {
          store.reorderMembers(draggedMemberId, targetId);
          renderAll();
        }
      });

      row.addEventListener('dragend', () => {
        row.classList.remove('dragging');
        row.classList.remove('drag-over');
        draggedMemberId = null;
      });
    });
  }

  teamForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = editTeamIdInput.value;
    const name = teamNameInput.value.trim();
    const color = teamColorInput.value;

    if (name) {
      if (id) {
        store.updateTeam(id, { name, color });
      } else {
        store.addTeam(name, color);
      }
      resetTeamForm();
      renderAll();
    }
  });

  btnCancelEditTeam.addEventListener('click', () => {
    resetTeamForm();
  });

  function resetTeamForm() {
    editTeamIdInput.value = '';
    teamNameInput.value = '';
    teamColorInput.value = '#3b82f6';
    btnSaveTeam.textContent = '保存';
    btnCancelEditTeam.style.display = 'none';
    teamFormSummary.innerHTML = '<i class="fa-solid fa-people-group"></i> チームの追加・編集';
  }

  memberForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = editMemberIdInput.value;
    const teamId = memberTeamSelect.value || '';
    const name = memberNameInput.value.trim();
    const avatar = memberAvatarInput ? (memberAvatarInput.value.trim() || 'fa-user') : 'fa-user';
    const isLeader = memberIsLeaderInput ? memberIsLeaderInput.checked : false;

    if (name) {
      if (id) {
        store.updateMember(id, { teamId, name, avatar, isLeader });
      } else {
        store.addMember(name, teamId, avatar, isLeader);
      }
      resetMemberForm();
      renderAll();
    }
  });

  btnCancelEditMember.addEventListener('click', () => {
    resetMemberForm();
  });

  function resetMemberForm() {
    editMemberIdInput.value = '';
    memberNameInput.value = '';
    if (memberAvatarInput) memberAvatarInput.value = 'fa-user';
    if (memberIsLeaderInput) memberIsLeaderInput.checked = false;
    memberTeamSelect.value = '';
    btnSaveMember.textContent = '保存';
    btnCancelEditMember.style.display = 'none';
    memberFormSummary.innerHTML = '<i class="fa-solid fa-user-plus"></i> 参加者の追加・編集';
  }


  window.copyUrlWithFeedback = function(text, btn) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    if (btn) {
      const originalHTML = btn.innerHTML;
      btn.innerHTML = '<i class="fa-solid fa-check" style="color:#10b981;"></i>';
      btn.title = 'コピー完了！';
      setTimeout(() => {
        btn.innerHTML = originalHTML;
        btn.title = 'URLをコピー';
      }, 1500);
    }
  };

  window.copyOBSUrl = function(btn) {
    const obsUrl = new URL('index.html', window.location.href).href;
    window.copyUrlWithFeedback(obsUrl, btn);
  };

  // --- TAB 3/4: CSV, BACKUP & RESPONSES RESET HANDLERS ---
  function getBackupTimestamp() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  }

  async function exportWithSaveLocation(content, defaultFileName, fileTypes, mimeType, feedbackBtn) {
    let savedByPicker = false;
    let pickerError = null;

    if (typeof window.showSaveFilePicker === 'function') {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: defaultFileName,
          types: fileTypes
        });
        const writable = await handle.createWritable();
        await writable.write(content);
        await writable.close();
        savedByPicker = true;
      } catch (err) {
        if (err.name === 'AbortError') {
          // User clicked "Cancel" in the native OS dialog
          return;
        }
        // Fallback retry without types constraint (helps in some Brave / Chromium environments)
        try {
          const handle = await window.showSaveFilePicker({
            suggestedName: defaultFileName
          });
          const writable = await handle.createWritable();
          await writable.write(content);
          await writable.close();
          savedByPicker = true;
        } catch (retryErr) {
          if (retryErr.name === 'AbortError') return;
          pickerError = err;
          console.warn('showSaveFilePicker error:', err);
        }
      }
    }

    if (!savedByPicker) {
      downloadFile(content, defaultFileName, mimeType);
    }

    // Auto-save a copy to server's QuizKnocker/backup/ folder if server is reachable
    let serverSaved = false;
    if (typeof fetch !== 'undefined' && location.protocol.startsWith('http')) {
      try {
        const res = await fetch('/api/backup/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: defaultFileName, content })
        });
        if (res.ok) serverSaved = true;
      } catch (e) {}
    }

    // Diagnostic notification if save dialog could not open
    if (!savedByPicker && !pickerError && typeof window.showSaveFilePicker !== 'function') {
      const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
      const isFileProtocol = location.protocol === 'file:';

      let reason = '';
      if (isFileProtocol) {
        reason = '【理由】file:// で直接開いているため (ターミナルで node server.js を起動し、http://localhost:3000/admin.html から開くとダイアログが有効になります)';
      } else if (isSafari) {
        reason = '【理由】Safariブラウザのため (SafariはWeb標準の保存先選択APIに非対応です。Chrome / Edgeをご利用いただくか、Safariの「設定 > 一般 > ファイルのダウンロード先 > 各ダウンロードについて保存先を確認」を有効にしてください)';
      } else {
        reason = '【理由】お使いのブラウザが保存先選択API (File System Access API) に非対応のため';
      }

      alert(`ファイルを書き出しました！\n\n${reason}\n\n※ファイルは「ダウンロード」フォルダおよび「QuizKnocker/backup/」フォルダに保存されています。`);
    } else if (pickerError) {
      alert(`保存先選択ダイアログでエラーが発生したため、ダウンロードフォルダに保存しました:\n[${pickerError.name}] ${pickerError.message}`);
    }

    if (feedbackBtn) {
      const origHTML = feedbackBtn.innerHTML;
      feedbackBtn.innerHTML = `<i class="fa-solid fa-check" style="color:#10b981;"></i> 書き出し完了`;
      setTimeout(() => { feedbackBtn.innerHTML = origHTML; }, 2000);
    }
  }

  btnExportQuestionsCSV.addEventListener('click', () => {
    const csvContent = store.exportQuestionsCSV();
    const fileName = `qk_question_${getBackupTimestamp()}.csv`;
    const fileTypes = [{
      description: 'CSV ファイル (*.csv)',
      accept: { 'text/csv': ['.csv'] }
    }];
    exportWithSaveLocation(csvContent, fileName, fileTypes, 'text/csv;charset=utf-8;', btnExportQuestionsCSV);
  });

  btnExportFullJSON.addEventListener('click', () => {
    const jsonContent = store.exportFullBackupJSON();
    const fileName = `qk_backup_${getBackupTimestamp()}.json`;
    const fileTypes = [{
      description: 'JSON バックアップファイル (*.json)',
      accept: { 'application/json': ['.json'] }
    }];
    exportWithSaveLocation(jsonContent, fileName, fileTypes, 'application/json;charset=utf-8;', btnExportFullJSON);
  });

  if (importQuestionsFile) {
    importQuestionsFile.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target.result;
        const ok = store.importQuestionsCSV(content);
        if (ok) {
          alert('問題一覧 (CSV) を読み込みました！');
          selectedQuestionId = store.state.questions[0]?.id || null;
          renderAll();
        } else {
          alert('CSVファイルの読み込みに失敗しました。フォーマットを確認してください。');
        }
        importQuestionsFile.value = '';
      };
      reader.readAsText(file);
    });
  }

  if (importBackupFile) {
    importBackupFile.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target.result;
        const ok = store.importFullBackupJSON(content);
        if (ok) {
          alert('バックアップデータを読み込みました！');
          selectedQuestionId = store.state.questions[0]?.id || null;
          renderAll();
        } else {
          alert('JSONファイルの読み込みに失敗しました。フォーマットを確認してください。');
        }
        importBackupFile.value = '';
      };
      reader.readAsText(file);
    });
  }

  if (resetResponsesBtn) {
    resetResponsesBtn.addEventListener('click', () => {
      if (confirm('本当に回答をすべてリセット（削除）しますか？')) {
        store.resetAllResponses();
        renderAll();
      }
    });
  }

  // --- BACKUP FOLDER FILE LIST & DIRECT RESTORE ---
  async function renderBackupFileList() {
    const container = document.getElementById('backupFileListContainer');
    if (!container) return;

    if (!location.protocol.startsWith('http')) {
      container.innerHTML = '<div style="font-size:0.75rem; color:var(--text-sub); text-align:center; padding:8px;">サーバー起動中 (http://localhost:3000) に利用できます</div>';
      return;
    }

    try {
      const res = await fetch('/api/backup/list');
      if (!res.ok) throw new Error('API Error');
      const data = await res.json();
      const files = data.files || [];

      if (files.length === 0) {
        container.innerHTML = '<div style="font-size:0.75rem; color:var(--text-sub); text-align:center; padding:8px;">backup/ フォルダ内にファイルがありません</div>';
        return;
      }

      container.innerHTML = files.map(file => {
        const isJson = file.filename.endsWith('.json');
        const icon = isJson ? 'fa-box-archive' : 'fa-file-csv';
        const dateStr = new Date(file.updatedAt).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        const sizeStr = file.size < 1024 ? `${file.size} B` : `${(file.size / 1024).toFixed(1)} KB`;

        return `
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 8px; background:#f8f9fa; border:1px solid var(--border-color); border-radius:var(--radius-sm); font-size:0.75rem;">
            <div style="display:flex; align-items:center; gap:6px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;">
              <i class="fa-solid ${icon}" style="color:var(--accent-primary); flex-shrink:0;"></i>
              <span style="font-weight:600; color:var(--text-main); overflow:hidden; text-overflow:ellipsis;" title="${escapeHTML(file.filename)}">${escapeHTML(file.filename)}</span>
              <span style="color:var(--text-sub); font-size:0.7rem; flex-shrink:0;">(${dateStr}, ${sizeStr})</span>
            </div>
            <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
              <button class="btn btn-secondary" onclick="window.restoreBackupDirect('${escapeHTML(file.filename)}')" style="padding:2px 8px; font-size:0.72rem;" title="このバックアップをQuizKnockerに読み込みます">
                <i class="fa-solid fa-file-import"></i> 読み込む
              </button>
              <a class="btn btn-secondary" href="/api/backup/get?file=${encodeURIComponent(file.filename)}" download="${escapeHTML(file.filename)}" style="padding:2px 6px; font-size:0.72rem;" title="ダウンロード">
                <i class="fa-solid fa-download"></i>
              </a>
            </div>
          </div>
        `;
      }).join('');
    } catch (e) {
      container.innerHTML = '<div style="font-size:0.75rem; color:var(--text-sub); text-align:center; padding:8px;">一覧の取得に失敗しました</div>';
    }
  }

  window.restoreBackupDirect = async function(filename) {
    if (!confirm(`「${filename}」を読み込んでデータを復元しますか？\n(現在のデータは上書きされます)`)) return;
    try {
      const res = await fetch(`/api/backup/get?file=${encodeURIComponent(filename)}`);
      if (!res.ok) throw new Error('Failed to fetch file');
      const content = await res.text();
      
      let ok = false;
      if (filename.endsWith('.json')) {
        ok = store.importFullBackupJSON(content);
      } else if (filename.endsWith('.csv')) {
        ok = store.importQuestionsCSV(content);
      }
      if (ok) {
        alert(`「${filename}」を読み込みました！`);
        selectedQuestionId = store.state.questions[0]?.id || null;
        renderAll();
      } else {
        alert('ファイルの読み込みに失敗しました。');
      }
    } catch (err) {
      alert('エラー: ' + err.message);
    }
  };

  const btnRefreshBackupList = document.getElementById('btnRefreshBackupList');
  if (btnRefreshBackupList) {
    btnRefreshBackupList.addEventListener('click', () => {
      renderBackupFileList();
    });
  }

  function downloadFile(content, fileName, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function renderAvatarIconHTML(avatarStr) {
    if (!avatarStr) return '<i class="fa-solid fa-user"></i>';
    if (avatarStr.startsWith('fa-') || avatarStr.startsWith('fa ')) {
      return `<i class="fa-solid ${escapeHTML(avatarStr)}"></i>`;
    }
    return escapeHTML(avatarStr);
  }

  function renderSettingsSection() {
    setBgTransparent.checked = store.state.settings?.bgTransparent !== false;
  }

  setBgTransparent.addEventListener('change', () => {
    store.updateSettings({ bgTransparent: setBgTransparent.checked });
  });

  // --- QUESTION TYPES (回答方法) SECTION ---
  function renderQuestionTypesSection() {
    const container = document.getElementById('questionTypesListContainer');
    if (!container) return;

    const types = store.getQuestionTypes ? store.getQuestionTypes() : [];
    container.innerHTML = types.map(t => {
      const choicesStr = (t.choices || []).join(', ');
      const isDefault = ['marubatsu', 'choice3', 'choice4', 'free'].includes(t.id);

      return `
        <div style="display: flex; gap: 6px; align-items: center; background: #ffffff; border: 1px solid var(--border-color); padding: 6px 8px; border-radius: var(--radius-sm);">
          <input type="text" value="${escapeHTML(t.name)}" onchange="window.updateTypeDirect('${t.id}')" id="typeName_${t.id}" style="flex: 1; font-size: 0.78rem; font-weight: 700;" placeholder="種類名">
          <input type="text" value="${escapeHTML(choicesStr)}" onchange="window.updateTypeDirect('${t.id}')" id="typeChoices_${t.id}" style="flex: 1; font-size: 0.78rem; font-family: monospace;" placeholder="選択肢 (カンマ区切り)">
          ${!isDefault ? `
            <button type="button" class="btn btn-danger" onclick="window.deleteTypeDirect('${t.id}')" style="padding: 2px 6px; font-size: 0.72rem;" title="削除">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          ` : '<span style="font-size: 0.68rem; color: var(--text-sub); width: 28px; text-align: center;">標準</span>'}
        </div>
      `;
    }).join('');
  }

  window.updateTypeDirect = function(id) {
    const nameEl = document.getElementById(`typeName_${id}`);
    const choicesEl = document.getElementById(`typeChoices_${id}`);
    if (nameEl) {
      store.updateQuestionType(id, nameEl.value.trim(), choicesEl ? choicesEl.value.trim() : '');
      renderAll();
    }
  };

  window.deleteTypeDirect = function(id) {
    if (confirm('この回答方法を削除しますか？')) {
      store.deleteQuestionType(id);
      renderAll();
    }
  };

  const typeForm = document.getElementById('typeForm');
  const typeNameInput = document.getElementById('typeNameInput');
  const typeChoicesInput = document.getElementById('typeChoicesInput');

  if (typeForm) {
    typeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = typeNameInput.value.trim();
      const choices = typeChoicesInput.value.trim();
      if (name) {
        store.addQuestionType(name, choices);
        typeNameInput.value = '';
        typeChoicesInput.value = '';
        renderAll();
      }
    });
  }

  resetDefaultBtn.addEventListener('click', () => {
    if (confirm('データを初期状態にリセットしますか？')) {
      store.resetToDefault();
      selectedQuestionId = store.state.questions[0]?.id || null;
      renderAll();
    }
  });

  function getQuestionFormatTag(q) {
    const types = store.getQuestionTypes ? store.getQuestionTypes() : [];
    const found = types.find(t => t.id === q.type);
    if (found) {
      return `[${escapeHTML(found.name)}]`;
    }
    switch (q.type) {
      case 'marubatsu': return '[マルバツ]';
      case 'choice3': return '[3択:A,B,C]';
      case 'choice4': return '[4択:A,B,C,D]';
      case 'sort4': return '[並べ替え:A,B,C,D]';
      case 'free': return '[フリー]';
      default: return `[${escapeHTML(q.type)}]`;
    }
  }

  // Using global escapeHTML defined in app.js

  // --- Network Share Info ---
  const networkIpList = document.getElementById('networkIpList');
  const btnShowNetworkModal = document.getElementById('btnShowNetworkModal');

  function getIpCategory(ip, index) {
    if (ip.startsWith('100.64.') || ip.startsWith('100.65.') || ip.startsWith('100.66.') || ip.startsWith('100.67.')) {
      return { category: 'other', label: 'VPN・リモート接続用 (Tailscale等)' };
    }
    if (ip.startsWith('192.168.139.') || ip.startsWith('192.168.56.') || ip.startsWith('172.17.') || ip.startsWith('172.18.')) {
      return { category: 'other', label: '仮想ネットワーク用 (Parallels, Docker, テザリング等)' };
    }
    if (index === 0) {
      return { category: 'main', label: '通常接続 (同じWi-Fi / LAN用)' };
    }
    return { category: 'other', label: 'その他のネットワーク接続用' };
  }

  function renderIpCard(ip, port, label, isMain = false) {
    return `
      <div style="background:#ffffff; border:1px solid ${isMain ? 'var(--accent-primary-border)' : 'var(--border-color)'}; border-radius:var(--radius-md); padding:10px 12px; margin-bottom:8px; ${isMain ? 'box-shadow: 0 1px 3px rgba(16,163,127,0.08);' : ''}">
        <div style="font-weight:700; color:${isMain ? 'var(--accent-primary)' : 'var(--text-main)'}; font-size:0.86rem; margin-bottom:6px;">
          ${isMain ? '<i class="fa-solid fa-star" style="margin-right:4px;"></i>' : '<i class="fa-solid fa-network-wired" style="margin-right:4px;"></i>'} ${label}
        </div>
        
        <div style="font-weight:600; color:var(--text-main); font-size:0.8rem; margin-bottom:3px;">
          <i class="fa-solid fa-desktop" style="color:var(--accent-primary); margin-right:4px;"></i> OBS表示用URL:
        </div>
        <div style="display:flex; gap:6px; align-items:center; margin-bottom:8px;">
          <input type="text" readonly value="http://${ip}:${port}/index.html" style="flex:1; width:100%; min-width:0; font-size:0.78rem; font-family:monospace; background:#f4f4f6;">
          <button type="button" class="obs-icon-btn" onclick="window.copyUrlWithFeedback('http://${ip}:${port}/index.html', this)" title="OBS用URLをコピー">
            <i class="fa-regular fa-copy"></i>
          </button>
        </div>

        <div style="font-weight:600; color:var(--text-main); font-size:0.8rem; margin-bottom:3px;">
          <i class="fa-solid fa-chart-simple" style="color:#3b82f6; margin-right:4px;"></i> 点数表示URL (常時確認用):
        </div>
        <div style="display:flex; gap:6px; align-items:center; margin-bottom:8px;">
          <input type="text" readonly value="http://${ip}:${port}/scores.html" style="flex:1; width:100%; min-width:0; font-size:0.78rem; font-family:monospace; background:#f4f4f6;">
          <button type="button" class="obs-icon-btn" onclick="window.copyUrlWithFeedback('http://${ip}:${port}/scores.html', this)" title="点数表示URLをコピー">
            <i class="fa-regular fa-copy"></i>
          </button>
        </div>

        <div style="font-weight:600; color:var(--text-main); font-size:0.8rem; margin-bottom:3px;">
          <i class="fa-solid fa-table-cells" style="color:var(--text-sub); margin-right:4px;"></i> 管理画面URL:
        </div>
        <div style="display:flex; gap:6px; align-items:center;">
          <input type="text" readonly value="http://${ip}:${port}/admin.html" style="flex:1; width:100%; min-width:0; font-size:0.78rem; font-family:monospace; background:#f4f4f6;">
          <button type="button" class="obs-icon-btn" onclick="window.copyUrlWithFeedback('http://${ip}:${port}/admin.html', this)" title="管理画面URLをコピー">
            <i class="fa-regular fa-copy"></i>
          </button>
        </div>
      </div>
    `;
  }

  function loadNetworkInfo() {
    if (!location.protocol.startsWith('http')) return;

    fetch('/api/network-info')
      .then(res => res.json())
      .then(data => {
        if (!data || !data.localIps) return;
        if (data.version) {
          const badge = document.getElementById('appVersionBadge');
          if (badge) {
            badge.textContent = `v${data.version}`;
          }
        }

        const port = data.port || 3000;
        const ips = data.localIps || [];

        if (networkIpList) {
          if (ips.length === 0) {
            networkIpList.innerHTML = `<div>ローカルIPアドレスが検出されませんでした。</div>`;
            return;
          }

          const mainItems = [];
          const otherItems = [];

          ips.forEach((ip, idx) => {
            const cat = getIpCategory(ip, idx);
            if (cat.category === 'main' && mainItems.length === 0) {
              mainItems.push(renderIpCard(ip, port, cat.label, true));
            } else {
              otherItems.push(renderIpCard(ip, port, cat.label, false));
            }
          });

          let html = mainItems.join('');

          if (otherItems.length > 0) {
            html += `
              <details style="margin-top: 8px;">
                <summary style="cursor:pointer; font-weight:700; color:var(--text-sub); font-size:0.82rem; padding: 4px 0;">
                  その他の接続方法 (仮想ネットワーク・VPN用) を表示
                </summary>
                <div style="margin-top: 8px;">
                  ${otherItems.join('')}
                </div>
              </details>
            `;
          }

          networkIpList.innerHTML = html;
        }
      })
      .catch(() => {});
  }

  loadNetworkInfo();

  // --- Sidebar Collapse/Expand Toggle ---
  function initInspectorSidebarToggle() {
    const layout = document.querySelector('.two-column-layout');
    // Clear legacy open flag and always default to closed (true)
    localStorage.removeItem('quiz_knocker_sidebar_collapsed');
    const sessionState = sessionStorage.getItem('quiz_knocker_sidebar_collapsed_v2');
    const isCollapsed = sessionState === 'false' ? false : true;

    function updateButtonStates(collapsed) {
      const btnToggle = document.getElementById('btnToggleInspector');
      if (btnToggle) {
        if (collapsed) {
          btnToggle.classList.add('active');
          btnToggle.title = '右カラム設定パネルを表示';
        } else {
          btnToggle.classList.remove('active');
          btnToggle.title = '右カラム設定パネルを非表示';
        }
      }
    }

    if (isCollapsed && layout) {
      layout.classList.add('sidebar-collapsed');
      document.body.classList.add('sidebar-collapsed');
      updateButtonStates(true);
    } else if (layout) {
      layout.classList.remove('sidebar-collapsed');
      document.body.classList.remove('sidebar-collapsed');
      updateButtonStates(false);
    }

    function toggleSidebar() {
      if (!layout) return;
      const collapsed = layout.classList.toggle('sidebar-collapsed');
      document.body.classList.toggle('sidebar-collapsed', collapsed);
      updateButtonStates(collapsed);
      sessionStorage.setItem('quiz_knocker_sidebar_collapsed_v2', collapsed ? 'true' : 'false');
      if (!collapsed) {
        setTimeout(updateTabIndicator, 330);
      }
    }

    window.toggleInspectorSidebar = toggleSidebar;

    const btnToggle = document.getElementById('btnToggleInspector');
    if (btnToggle) btnToggle.addEventListener('click', toggleSidebar);

    const btnClose = document.getElementById('btnCloseInspector');
    if (btnClose) btnClose.addEventListener('click', toggleSidebar);

    const btnFloating = document.getElementById('btnFloatingInspector');
    if (btnFloating) btnFloating.addEventListener('click', toggleSidebar);
  }

  initInspectorSidebarToggle();

  // Initial Load & Listen for external updates
  renderAll();

  store.channel.onmessage = (event) => {
    if (event.data && event.data.type === 'STATE_UPDATE') {
      renderAll();
    }
  };

  // SSE Remote sync listener
  window.addEventListener('QUIZE_KNOCKER_STATE_UPDATE', () => {
    renderAll();
  });
});
