/**
 * QuizKnocker - OBS Display Overlay Script
 * Displays pure numbers (huge font at top, Noto Sans JP) and team names (smaller below),
 * with team color variable, spring pop animations, rolling numbers, and floating point delta badges.
 */

document.addEventListener('DOMContentLoaded', () => {
  const store = window.store;
  if (!store) {
    console.error('Store not initialized');
    return;
  }

  const scoreboardGrid = document.getElementById('scoreboardGrid');
  let lastDisplayedScores = {};
  let wasOverlayVisible = false;

  function animateScoreChange(scoreEl, fromScore, toScore, teamId) {
    const delta = toScore - fromScore;
    if (delta === 0) return;

    // 1. Fast Smooth Count-up / Count-down Rolling Number Counter (250ms)
    const duration = 250;
    const startTime = performance.now();

    function updateNumber(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const easeProgress = 1 - Math.pow(1 - progress, 3);
      const currentVal = Math.round(fromScore + delta * easeProgress);
      scoreEl.textContent = currentVal;

      if (progress < 1) {
        requestAnimationFrame(updateNumber);
      } else {
        scoreEl.textContent = toScore;
      }
    }
    requestAnimationFrame(updateNumber);

    // 3. Floating Points Delta Badge (+10 PT / -10 PT)
    const container = document.getElementById(`delta-container-${teamId}`);
    if (container) {
      container.innerHTML = '';
      const badge = document.createElement('div');
      const isUp = delta > 0;
      const absDelta = Math.abs(delta);
      badge.className = `delta-badge ${isUp ? 'delta-up' : 'delta-down'}`;
      badge.textContent = isUp ? `▲${absDelta}pt` : `${absDelta}pt▼`;
      container.appendChild(badge);

      setTimeout(() => {
        if (badge.parentNode) {
          badge.parentNode.removeChild(badge);
        }
      }, 1200);
    }
  }

  function renderOBS(state, computed) {
    if (!scoreboardGrid) return;
    const currentState = state || store.state;
    const currentComputed = computed || store.getComputedScores();

    if (!currentState || !currentComputed) return;

    // Background transparency setting
    if (currentState.settings?.bgTransparent !== false) {
      document.body.classList.remove('dark-bg');
    } else {
      document.body.classList.add('dark-bg');
    }

    // Overlay Visibility setting (pure fast opacity fade in/out: ~150ms)
    const isOverlayVisible = currentState.settings?.overlayVisible !== false;
    const overlayContainer = document.querySelector('.overlay-container') || scoreboardGrid;
    if (overlayContainer) {
      overlayContainer.style.transform = 'none';
      if (isOverlayVisible) {
        overlayContainer.style.opacity = '1';
        overlayContainer.style.visibility = 'visible';
        overlayContainer.style.transition = 'opacity 0.15s ease-out, visibility 0.15s ease-out';
      } else {
        overlayContainer.style.opacity = '0';
        overlayContainer.style.visibility = 'hidden';
        overlayContainer.style.transition = 'opacity 0.12s ease-in, visibility 0.12s ease-in';
      }
    }

    // Dynamic Favicon (🧠 visible / 💤 hidden)
    const faviconEmoji = isOverlayVisible ? '🧠' : '💤';
    const statusText = isOverlayVisible ? '' : ' [非表示]';
    document.title = `QuizKnocker - OBS表示用スコアボード${statusText}`;
    let link = document.querySelector("link[rel*='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = `data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>${faviconEmoji}</text></svg>`;

    const { teamScores } = currentComputed;
    const teams = currentState.teams || [];

    if (teams.length === 0) {
      scoreboardGrid.innerHTML = '<div style="color:#ffffff; font-size:2rem; margin:auto; font-family:sans-serif;">チームが設定されていません</div>';
      return;
    }

    const existingCards = scoreboardGrid.querySelectorAll('.team-card');
    if (existingCards.length !== teams.length) {
      scoreboardGrid.innerHTML = '';
      teams.forEach(team => {
        const teamCard = document.createElement('div');
        teamCard.className = 'team-card';
        teamCard.style.setProperty('--team-color', team.color || '#3b82f6');
        teamCard.style.setProperty('--team-glow', `${team.color || '#3b82f6'}66`);

        const totalScore = (teamScores && teamScores[team.id] !== undefined) ? teamScores[team.id] : 0;
        const initialDisplayScore = (lastDisplayedScores[team.id] !== undefined) ? lastDisplayedScores[team.id] : totalScore;

        teamCard.innerHTML = `
          <div class="team-score-box">
            <div class="delta-badge-container" id="delta-container-${team.id}"></div>
            <span class="team-total-score" id="team-score-${team.id}">${initialDisplayScore}</span>
          </div>
          <div class="team-name-box">
            <span class="team-name">${escapeHTML(team.name)}</span>
          </div>
        `;

        scoreboardGrid.appendChild(teamCard);
      });
    }

    const justRevealed = !wasOverlayVisible && isOverlayVisible;

    if (isOverlayVisible) {
      // If overlay is visible (or just revealed), animate any score changes from lastDisplayedScores
      const delayMs = justRevealed ? 80 : 0;
      setTimeout(() => {
        teams.forEach(team => {
          const scoreEl = document.getElementById(`team-score-${team.id}`);
          const totalScore = (teamScores && teamScores[team.id] !== undefined) ? teamScores[team.id] : 0;
          const prevScore = (lastDisplayedScores[team.id] !== undefined) ? lastDisplayedScores[team.id] : totalScore;

          if (scoreEl && prevScore !== totalScore) {
            animateScoreChange(scoreEl, prevScore, totalScore, team.id);
          } else if (scoreEl) {
            scoreEl.textContent = totalScore;
          }
          lastDisplayedScores[team.id] = totalScore;
        });
      }, delayMs);
    } else {
      // When hidden: prepare DOM with the last visually displayed score and defer animation
      teams.forEach(team => {
        const scoreEl = document.getElementById(`team-score-${team.id}`);
        const totalScore = (teamScores && teamScores[team.id] !== undefined) ? teamScores[team.id] : 0;
        if (lastDisplayedScores[team.id] === undefined) {
          lastDisplayedScores[team.id] = totalScore;
        }
        if (scoreEl) {
          scoreEl.textContent = lastDisplayedScores[team.id];
        }
      });
    }

    wasOverlayVisible = isOverlayVisible;
  }

  // Using global escapeHTML defined in app.js

  // Initial render
  renderOBS();

  // BroadcastChannel listener
  store.channel.onmessage = (event) => {
    if (event.data && event.data.type === 'STATE_UPDATE') {
      renderOBS(event.data.state, event.data.computed);
    }
  };

  // SSE Remote sync listener
  window.addEventListener('QUIZE_KNOCKER_STATE_UPDATE', (e) => {
    if (e.detail) {
      renderOBS(e.detail.state, e.detail.computed);
    } else {
      renderOBS();
    }
  });

  // Storage listener for cross-tab fallback
  window.addEventListener('storage', (e) => {
    if (e.key === 'quize_knocker_state_v1' && window.store) {
      window.store.state = window.store.loadState();
      renderOBS(window.store.state, window.store.getComputedScores(window.store.publishedState));
    }
  });
});
