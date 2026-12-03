/**
 * QuizKnocker - Hybrid Store & Zero-Dependency Sync Engine
 * Handles data models, score calculations, localStorage persistence,
 * native BroadcastChannel cross-tab sync, and standard SSE/Fetch network sync.
 */

const STORAGE_KEY = 'quiz_knocker_state_v1';
const BROADCAST_CHANNEL_NAME = 'quiz_knocker_sync';

// Default question types (answer methods)
const DEFAULT_QUESTION_TYPES = [
  { id: 'marubatsu', name: '○ ✕ (マルバツ)', choices: ['○', '✕'] },
  { id: 'choice3', name: '3択 (A, B, C)', choices: ['A', 'B', 'C'] },
  { id: 'choice4', name: '4択 (A, B, C, D)', choices: ['A', 'B', 'C', 'D'] },
  { id: 'sort4', name: '並べ替え (4択: A, B, C, D)', choices: ['A', 'B', 'C', 'D'] },
  { id: 'free', name: 'フリー回答', choices: [] }
];

// Default initial state
const DEFAULT_STATE = {
  settings: {
    title: 'QUIZ KNOCKER CHAMPIONSHIP',
    showQuestionInfo: true,
    showMemberAnswers: true,
    bgTransparent: true,
    overlayVisible: true
  },
  questionTypes: DEFAULT_QUESTION_TYPES,
  teams: [
    { id: 'team-1', name: 'レッドフェニックス', color: '#10a37f' },
    { id: 'team-2', name: 'ブルーサンダー', color: '#3b82f6' }
  ],
  members: [
    { id: 'mem-1', teamId: 'team-1', name: 'たなか', avatar: 'fa-user' },
    { id: 'mem-2', teamId: 'team-1', name: 'すずき', avatar: 'fa-user-ninja' },
    { id: 'mem-3', teamId: 'team-2', name: 'さとう', avatar: 'fa-user-astronaut' },
    { id: 'mem-4', teamId: 'team-2', name: 'たかはし', avatar: 'fa-graduation-cap' }
  ],
  questions: [
    {
      id: 'q-1',
      title: '第1問',
      text: '日本で一番高い山は富士山である。',
      targetScope: 'individual',
      type: 'marubatsu',
      choices: ['○', '✕'],
      correctAnswer: '○',
      points: 10
    },
    {
      id: 'q-2',
      title: '第2問',
      text: '太陽系で最も大きい惑星はどれ？',
      targetScope: 'individual',
      type: 'choice4',
      choices: ['A', 'B', 'C', 'D'],
      correctAnswer: 'B',
      points: 20
    },
    {
      id: 'q-3',
      title: '第3問',
      text: '日本の現在の首都はどこでしょう？',
      targetScope: 'individual',
      type: 'free',
      choices: [],
      correctAnswer: '東京',
      points: 30
    }
  ],
  currentQuestionId: 'q-1',
  responses: {},
  manualAdjustments: {}
};

class QuizKnockerStore {
  constructor() {
    this.clientId = 'client_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now();
    this.channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    this.hasPendingChanges = false;
    this.state = this.loadState();
    this.publishedState = JSON.parse(JSON.stringify(this.state));
    const draftState = this.loadDraftState();
    if (draftState) {
      this.state = draftState;
      this.hasPendingChanges = true;
    }
    this.historyStack = this.loadHistory();
    this.initNetworkSync();
  }

  loadHistory() {
    try {
      const saved = sessionStorage.getItem('quiz_knocker_history_v1') || localStorage.getItem('quiz_knocker_history_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  }

  saveHistory() {
    try {
      sessionStorage.setItem('quiz_knocker_history_v1', JSON.stringify(this.historyStack));
    } catch (e) {}
  }

  canUndo() {
    return Array.isArray(this.historyStack) && this.historyStack.length > 0;
  }

  undo() {
    if (!this.canUndo()) return false;
    const previousSnapshot = this.historyStack.pop();
    this.saveHistory();
    if (!previousSnapshot) return false;

    this.state = JSON.parse(JSON.stringify(previousSnapshot));
    this.publishedState = JSON.parse(JSON.stringify(previousSnapshot));
    this.hasPendingChanges = false;

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.publishedState));
      localStorage.removeItem(STORAGE_KEY + '_draft');
    } catch (e) {}

    this.broadcast();
    window.dispatchEvent(new CustomEvent('QUIZE_KNOCKER_PENDING_CHANGE', { detail: { hasPending: false } }));
    window.dispatchEvent(new CustomEvent('QUIZ_KNOCKER_STATE_UPDATE', { detail: { state: this.publishedState, computed: this.getComputedScores() } }));
    return true;
  }

  initNetworkSync() {
    // Connect to server via standard Server-Sent Events (SSE)
    if (typeof EventSource !== 'undefined' && location.protocol.startsWith('http')) {
      try {
        this.eventSource = new EventSource('/api/events');
        this.eventSource.onmessage = (event) => {
          if (!event.data) return;
          try {
            const payload = JSON.parse(event.data);
            if (payload && payload.state) {
              // Avoid duplicate render if the SSE message was originated from this client
              if (payload.senderId && payload.senderId === this.clientId) {
                return;
              }
              this.handleIncomingState(payload);
            }
          } catch (err) {}
        };
      } catch (e) {
        console.warn('[QuizKnocker] SSE Connection not established (offline mode)');
      }

      // Fetch initial state from server on startup
      fetch('/api/state')
        .then(res => res.json())
        .then(remotePayload => {
          if (remotePayload && remotePayload.state) {
            this.handleIncomingState(remotePayload);
          } else {
            // Seed server with current local state if server has no state yet
            this.broadcast();
          }
        })
        .catch(() => {});
    }
  }

  handleIncomingState(payload) {
    if (!payload || !payload.state) return;
    if (!this.isValidState(payload.state)) {
      console.warn('[QuizKnocker] Ignored state with invalid identifiers');
      return;
    }
    const incomingState = this.mergeWithDefault(payload.state);
    this.publishedState = incomingState;
    if (!this.hasPendingChanges) {
      this.state = JSON.parse(JSON.stringify(incomingState));
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.publishedState));
    } catch (e) {}
    window.dispatchEvent(new CustomEvent('QUIZE_KNOCKER_STATE_UPDATE', { detail: payload }));
    window.dispatchEvent(new CustomEvent('QUIZ_KNOCKER_STATE_UPDATE', { detail: payload }));
  }

  loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('quize_knocker_state_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (this.isValidState(parsed)) return this.mergeWithDefault(parsed);
      }
    } catch (e) {
      console.error('Failed to load state from localStorage', e);
    }
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  // Drafts are kept separately so OBS always starts from the last published state,
  // while a reloaded admin dashboard can resume its uncommitted work.
  loadDraftState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY + '_draft');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (this.isValidState(parsed)) return this.mergeWithDefault(parsed);
      }
    } catch (e) {
      console.error('Failed to load draft state from localStorage', e);
    }
    return null;
  }

  mergeWithDefault(parsed) {
    if (!this.isValidState(parsed)) return JSON.parse(JSON.stringify(DEFAULT_STATE));
    return {
      settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) },
      questionTypes: parsed.questionTypes || DEFAULT_QUESTION_TYPES,
      teams: (parsed.teams || DEFAULT_STATE.teams).map(team => ({
        ...team,
        color: this.isValidColor(team.color) ? team.color : '#3b82f6'
      })),
      members: parsed.members || DEFAULT_STATE.members,
      questions: parsed.questions || DEFAULT_STATE.questions,
      currentQuestionId: parsed.currentQuestionId || (parsed.questions?.[0]?.id ?? 'q-1'),
      responses: parsed.responses || {},
      manualAdjustments: parsed.manualAdjustments || {}
    };
  }

  isSafeId(value) {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
  }

  isValidColor(value) {
    return typeof value === 'string' && /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/.test(value);
  }

  isValidState(state) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
    const validIdList = (list, additionalCheck = () => true) =>
      Array.isArray(list) && list.every(item => item && this.isSafeId(item.id) && additionalCheck(item));

    if (state.teams !== undefined && !validIdList(state.teams)) return false;
    if (state.members !== undefined && !validIdList(state.members, member =>
      member.teamId === undefined || member.teamId === '' || this.isSafeId(member.teamId))) return false;
    if (state.questions !== undefined && !validIdList(state.questions, question =>
      question.type === undefined || this.isSafeId(question.type))) return false;
    if (state.questionTypes !== undefined && !validIdList(state.questionTypes)) return false;
    if (state.currentQuestionId !== undefined && state.currentQuestionId !== '' && !this.isSafeId(state.currentQuestionId)) return false;

    const validIdMap = map => map && typeof map === 'object' && !Array.isArray(map) &&
      Object.keys(map).every(key => this.isSafeId(key));
    if (state.responses !== undefined) {
      if (!validIdMap(state.responses) || !Object.values(state.responses).every(validIdMap)) return false;
    }
    if (state.manualAdjustments !== undefined && !validIdMap(state.manualAdjustments)) return false;
    return true;
  }

  saveState(syncPublished = true) {
    if (syncPublished) {
      if (this.publishedState) {
        const prevSnap = JSON.parse(JSON.stringify(this.publishedState));
        const currentSnapStr = JSON.stringify(this.state);
        const prevSnapStr = JSON.stringify(prevSnap);
        if (currentSnapStr !== prevSnapStr) {
          if (!Array.isArray(this.historyStack)) this.historyStack = [];
          this.historyStack.push(prevSnap);
          if (this.historyStack.length > 30) {
            this.historyStack.shift();
          }
          this.saveHistory();
        }
      }
      this.publishedState = JSON.parse(JSON.stringify(this.state));
      this.hasPendingChanges = false;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.publishedState));
        localStorage.removeItem(STORAGE_KEY + '_draft');
      } catch (e) {}
      this.broadcast();
      window.dispatchEvent(new CustomEvent('QUIZE_KNOCKER_PENDING_CHANGE', { detail: { hasPending: false } }));
    } else {
      this.hasPendingChanges = true;
      try {
        localStorage.setItem(STORAGE_KEY + '_draft', JSON.stringify(this.state));
      } catch (e) {}
      window.dispatchEvent(new CustomEvent('QUIZE_KNOCKER_PENDING_CHANGE', { detail: { hasPending: true } }));
    }
  }

  commitAndBroadcast() {
    this.saveState(true);
  }

  broadcast(extraPayload = {}) {
    const targetState = this.publishedState || this.state;
    const computed = this.getComputedScores(targetState);
    const payload = {
      type: 'STATE_UPDATE',
      state: targetState,
      computed,
      senderId: this.clientId,
      timestamp: Date.now(),
      ...extraPayload
    };
    
    // Broadcast to tab via native BroadcastChannel
    try {
      this.channel.postMessage(payload);
    } catch (e) {}

    // Broadcast across network via standard HTTP POST
    if (typeof fetch !== 'undefined' && location.protocol.startsWith('http')) {
      fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).catch(() => {});
    }
  }

  resetToDefault() {
    this.state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    this.saveState();
  }

  resetAllResponses() {
    this.state.responses = {};
    this.saveState();
  }

  // --- Calculations ---
  getComputedScores(targetState = null) {
    const s = targetState || this.state;
    const memberScores = {};
    const memberDetails = {};

    (s.members || []).forEach(m => {
      memberScores[m.id] = 0;
      memberDetails[m.id] = {
        score: memberScores[m.id],
        correctCount: 0,
        wrongCount: 0
      };
    });

    const teamScores = {};
    (s.teams || []).forEach(t => {
      const adjustment = Number(s.manualAdjustments && s.manualAdjustments[t.id]);
      teamScores[t.id] = Number.isFinite(adjustment) ? adjustment : 0;
    });

    Object.keys(s.responses || {}).forEach(qId => {
      const q = (s.questions || []).find(item => item.id === qId);
      if (!q) return;

      const qResponses = (s.responses && s.responses[qId]) || {};
      const qPenaltyPoints = (q.hasPenalty && Number(q.penaltyPoints)) ? Number(q.penaltyPoints) : 0;

      if (q.targetScope === 'team') {
        const processedTeams = new Set();
        (s.members || []).forEach(m => {
          if (!m.teamId || processedTeams.has(m.teamId)) return;
          const resp = qResponses[m.id];
          if (!resp) return;
          processedTeams.add(m.teamId);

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
            }
          }

          if (isCorrect === true) {
            const earned = resp.points !== undefined ? resp.points : (q.points || 0);
            if (teamScores[m.teamId] !== undefined) {
              teamScores[m.teamId] += earned;
            }
          }

          // Team Penalty Deduction
          if (qPenaltyPoints > 0 && resp.penaltyCount) {
            const pCount = Number(resp.penaltyCount) || 0;
            if (pCount > 0 && teamScores[m.teamId] !== undefined) {
              teamScores[m.teamId] -= (pCount * qPenaltyPoints);
            }
          }
        });
      } else {
        Object.keys(qResponses).forEach(mId => {
          const resp = qResponses[mId];
          if (!resp) return;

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

          if (isCorrect === true) {
            const earned = resp.points !== undefined ? resp.points : (q.points || 0);
            if (memberScores[mId] !== undefined) {
              memberScores[mId] += earned;
              if (memberDetails[mId]) {
                memberDetails[mId].correctCount += 1;
              }
            }
          } else if (isCorrect === false) {
            if (memberDetails[mId]) {
              memberDetails[mId].wrongCount += 1;
            }
          }

          // Individual Penalty Deduction
          if (qPenaltyPoints > 0 && resp.penaltyCount) {
            const pCount = Number(resp.penaltyCount) || 0;
            if (pCount > 0 && memberScores[mId] !== undefined) {
              memberScores[mId] -= (pCount * qPenaltyPoints);
              if (memberDetails[mId]) {
                memberDetails[mId].penaltyCount = (memberDetails[mId].penaltyCount || 0) + pCount;
                memberDetails[mId].penaltyPointsTotal = (memberDetails[mId].penaltyPointsTotal || 0) + (pCount * qPenaltyPoints);
              }
            }
          }

          if (memberDetails[mId]) {
            memberDetails[mId].score = memberScores[mId];
          }
        });
      }
    });

    (s.members || []).forEach(m => {
      if (m.teamId && teamScores[m.teamId] !== undefined) {
        teamScores[m.teamId] += (memberScores[m.id] || 0);
      }
    });

    return {
      memberScores,
      teamScores,
      memberDetails
    };
  }

  // --- Mutators ---
  updateSettings(newSettings) {
    this.state.settings = { ...this.state.settings, ...newSettings };
    this.saveState();
  }

  toggleOverlayVisibility() {
    if (!this.state.settings) {
      this.state.settings = { ...DEFAULT_STATE.settings };
    }
    const current = this.state.settings.overlayVisible !== false;
    const nextVal = !current;
    this.state.settings.overlayVisible = nextVal;
    if (this.publishedState) {
      if (!this.publishedState.settings) {
        this.publishedState.settings = { ...this.state.settings };
      }
      this.publishedState.settings.overlayVisible = nextVal;
    }
    this.saveState(true);
    return nextVal;
  }

  addTeam(name, color = '#10a37f') {
    const id = 'team-' + Date.now();
    this.state.teams.push({ id, name, color });
    this.saveState();
    return id;
  }

  updateTeam(id, data) {
    const team = this.state.teams.find(t => t.id === id);
    if (team) {
      Object.assign(team, data);
      this.saveState();
    }
  }

  deleteTeam(id) {
    this.state.teams = this.state.teams.filter(t => t.id !== id);
    this.state.members.forEach(m => {
      if (m.teamId === id) {
        m.teamId = '';
      }
    });
    if (this.state.manualAdjustments) {
      delete this.state.manualAdjustments[id];
    }
    this.saveState();
  }

  setTeamManualAdjustment(teamId, adjustment) {
    if (!this.state.teams.some(team => team.id === teamId)) return;
    if (!this.state.manualAdjustments) this.state.manualAdjustments = {};
    const value = Number(adjustment);
    if (!Number.isFinite(value) || value === 0) {
      delete this.state.manualAdjustments[teamId];
    } else {
      this.state.manualAdjustments[teamId] = value;
    }
    this.saveState(false);
  }

  reorderTeams(teamIdsOrDragged, targetId) {
    if (Array.isArray(teamIdsOrDragged)) {
      const newTeams = [];
      teamIdsOrDragged.forEach(id => {
        const t = this.state.teams.find(item => item.id === id);
        if (t) newTeams.push(t);
      });
      this.state.teams = newTeams;
    } else if (typeof teamIdsOrDragged === 'string' && targetId) {
      const draggedId = teamIdsOrDragged;
      const teams = [...this.state.teams];
      const fromIndex = teams.findIndex(t => t.id === draggedId);
      const toIndex = teams.findIndex(t => t.id === targetId);
      if (fromIndex !== -1 && toIndex !== -1) {
        const [moved] = teams.splice(fromIndex, 1);
        teams.splice(toIndex, 0, moved);
        this.state.teams = teams;
      }
    }
    this.saveState();
  }

  addMember(name, teamId, avatar = 'fa-user', isLeader = false) {
    const id = 'mem-' + Date.now() + Math.floor(Math.random() * 100);
    if (isLeader && teamId) {
      this.state.members.forEach(m => {
        if (m.teamId === teamId) m.isLeader = false;
      });
    }
    this.state.members.push({ id, name, teamId, avatar, isLeader: !!isLeader });
    this.saveState();
    return id;
  }

  updateMember(id, data) {
    const member = this.state.members.find(m => m.id === id);
    if (member) {
      const targetTeamId = data.teamId !== undefined ? data.teamId : member.teamId;
      if (data.isLeader && targetTeamId) {
        this.state.members.forEach(m => {
          if (m.teamId === targetTeamId && m.id !== id) {
            m.isLeader = false;
          }
        });
      }
      Object.assign(member, data);
      this.saveState();
    }
  }

  deleteMember(id) {
    this.state.members = this.state.members.filter(m => m.id !== id);
    Object.keys(this.state.responses).forEach(qId => {
      if (this.state.responses[qId][id]) {
        delete this.state.responses[qId][id];
      }
    });
    this.saveState();
  }

  reorderMembers(memberIdsOrDragged, targetId) {
    if (Array.isArray(memberIdsOrDragged)) {
      const newMembers = [];
      memberIdsOrDragged.forEach(id => {
        const m = this.state.members.find(item => item.id === id);
        if (m) newMembers.push(m);
      });
      this.state.members = newMembers;
    } else if (typeof memberIdsOrDragged === 'string' && targetId) {
      const draggedId = memberIdsOrDragged;
      const members = [...this.state.members];
      const fromIndex = members.findIndex(m => m.id === draggedId);
      const toIndex = members.findIndex(m => m.id === targetId);
      if (fromIndex !== -1 && toIndex !== -1) {
        const [moved] = members.splice(fromIndex, 1);
        members.splice(toIndex, 0, moved);
        this.state.members = members;
      }
    }
    this.saveState();
  }

  addQuestion(title, text, type, choices, correctAnswer, points, targetScope = 'individual', hasPenalty = false, penaltyPoints = 10) {
    const id = 'q-' + Date.now();
    this.state.questions.push({
      id,
      title,
      text,
      targetScope: targetScope || 'individual',
      type,
      choices,
      correctAnswer,
      points: Number(points) || 10,
      hasPenalty: !!hasPenalty,
      penaltyPoints: (penaltyPoints !== undefined && !isNaN(Number(penaltyPoints))) ? Number(penaltyPoints) : 10
    });
    this.saveState();
    return id;
  }

  updateQuestion(id, data) {
    const q = this.state.questions.find(item => item.id === id);
    if (q) {
      Object.assign(q, {
        ...data,
        points: data.points !== undefined ? Number(data.points) : q.points,
        hasPenalty: data.hasPenalty !== undefined ? !!data.hasPenalty : q.hasPenalty,
        penaltyPoints: (data.penaltyPoints !== undefined && !isNaN(Number(data.penaltyPoints))) ? Number(data.penaltyPoints) : (q.penaltyPoints !== undefined ? q.penaltyPoints : 10)
      });
      this.saveState();
    }
  }

  deleteQuestion(id) {
    this.state.questions = this.state.questions.filter(q => q.id !== id);
    if (this.state.responses[id]) {
      delete this.state.responses[id];
    }
    if (this.state.currentQuestionId === id) {
      this.state.currentQuestionId = this.state.questions[0]?.id || '';
    }
    this.saveState();
  }

  reorderQuestions(questionIdsOrDragged, targetId) {
    if (Array.isArray(questionIdsOrDragged)) {
      const newQuestions = [];
      questionIdsOrDragged.forEach(id => {
        const q = this.state.questions.find(item => item.id === id);
        if (q) newQuestions.push(q);
      });
      this.state.questions = newQuestions;
    } else if (typeof questionIdsOrDragged === 'string' && targetId) {
      const draggedId = questionIdsOrDragged;
      const questions = [...this.state.questions];
      const fromIndex = questions.findIndex(q => q.id === draggedId);
      const toIndex = questions.findIndex(q => q.id === targetId);
      if (fromIndex !== -1 && toIndex !== -1) {
        const [moved] = questions.splice(fromIndex, 1);
        questions.splice(toIndex, 0, moved);
        this.state.questions = questions;
      }
    }
    this.saveState();
  }

  setCurrentQuestion(id) {
    this.state.currentQuestionId = id;
    if (this.publishedState) {
      this.publishedState.currentQuestionId = id;
    }
    if (!this.hasPendingChanges) {
      this.saveState(true);
    } else {
      this.saveState(false);
    }
  }

  setMemberResponse(questionId, memberId, answer, isCorrect = null) {
    if (!this.state.responses[questionId]) {
      this.state.responses[questionId] = {};
    }
    
    const q = this.state.questions.find(item => item.id === questionId);
    let calculatedCorrect = isCorrect;
    
    if (calculatedCorrect === null && answer !== undefined && answer !== '') {
      if (q && q.correctAnswer) {
        if (q.type === 'sort4') {
          const cleanUserAns = String(answer).replace(/[^a-dA-D]/g, '').toLowerCase();
          const cleanCorrectAns = String(q.correctAnswer).replace(/[^a-dA-D]/g, '').toLowerCase();
          calculatedCorrect = (cleanUserAns.length === 4 && cleanUserAns === cleanCorrectAns);
        } else {
          calculatedCorrect = String(answer).trim().toLowerCase() === String(q.correctAnswer).trim().toLowerCase();
        }
      }
    }

    const prevResp = this.state.responses[questionId][memberId] || {};

    this.state.responses[questionId][memberId] = {
      ...prevResp,
      answer,
      isCorrect: calculatedCorrect,
      points: q ? q.points : 10
    };

    this.saveState(false);
  }

  toggleMemberPenalty(questionId, memberId) {
    if (!this.state.responses[questionId]) {
      this.state.responses[questionId] = {};
    }
    const q = this.state.questions.find(item => item.id === questionId);
    if (!q || !q.hasPenalty) return;

    const committedResp = (this.publishedState && this.publishedState.responses && this.publishedState.responses[questionId] && this.publishedState.responses[questionId][memberId]) || {};
    const committedCount = Number(committedResp.penaltyCount) || 0;

    const currentResp = this.state.responses[questionId][memberId] || {};
    const currentCount = Number(currentResp.penaltyCount) || 0;

    let newCount = currentCount;
    if (currentCount > committedCount) {
      // Revert / cancel uncommitted penalty
      newCount = committedCount;
    } else {
      // Apply 1 penalty
      newCount = committedCount + 1;
    }

    this.state.responses[questionId][memberId] = {
      ...currentResp,
      penaltyCount: newCount,
      points: q.points || 10
    };

    this.saveState(false);
  }

  toggleTeamPenalty(questionId, teamId) {
    const q = this.state.questions.find(item => item.id === questionId);
    if (!q || !q.hasPenalty) return;

    const tMembers = (this.state.members || []).filter(m => m.teamId === teamId);
    if (tMembers.length === 0) return;

    const repMem = tMembers[0];
    const committedResp = (this.publishedState && this.publishedState.responses && this.publishedState.responses[questionId] && this.publishedState.responses[questionId][repMem.id]) || {};
    const committedCount = Number(committedResp.penaltyCount) || 0;

    const currentResp = (this.state.responses && this.state.responses[questionId] && this.state.responses[questionId][repMem.id]) || {};
    const currentCount = Number(currentResp.penaltyCount) || 0;

    let newCount = currentCount;
    if (currentCount > committedCount) {
      newCount = committedCount;
    } else {
      newCount = committedCount + 1;
    }

    if (!this.state.responses[questionId]) {
      this.state.responses[questionId] = {};
    }

    tMembers.forEach(mem => {
      const memResp = this.state.responses[questionId][mem.id] || {};
      this.state.responses[questionId][mem.id] = {
        ...memResp,
        penaltyCount: newCount,
        points: q.points || 10
      };
    });

    this.saveState(false);
  }

  getQuestionTypes() {
    const list = this.state.questionTypes || DEFAULT_QUESTION_TYPES;
    if (!list.some(t => t.id === 'sort4')) {
      const idx = list.findIndex(t => t.id === 'choice4');
      const insertIdx = idx !== -1 ? idx + 1 : list.length;
      list.splice(insertIdx, 0, { id: 'sort4', name: '並べ替え (4択: A, B, C, D)', choices: ['A', 'B', 'C', 'D'] });
    }
    return list;
  }

  addQuestionType(name, choicesStr) {
    const id = 'type-' + Date.now();
    const choices = typeof choicesStr === 'string'
      ? choicesStr.split(',').map(s => s.trim()).filter(s => s.length > 0)
      : (Array.isArray(choicesStr) ? choicesStr : []);
    if (!this.state.questionTypes) {
      this.state.questionTypes = [...DEFAULT_QUESTION_TYPES];
    }
    this.state.questionTypes.push({ id, name, choices });
    this.saveState();
    return id;
  }

  updateQuestionType(id, name, choicesStr) {
    if (!this.state.questionTypes) return;
    const item = this.state.questionTypes.find(t => t.id === id);
    if (item) {
      item.name = name;
      item.choices = typeof choicesStr === 'string'
        ? choicesStr.split(',').map(s => s.trim()).filter(s => s.length > 0)
        : choicesStr;
      this.saveState();
    }
  }

  deleteQuestionType(id) {
    if (!this.state.questionTypes) return;
    this.state.questionTypes = this.state.questionTypes.filter(t => t.id !== id);
    this.saveState();
  }

  getQuestionChoices(q) {
    if (!q) return [];
    const types = this.getQuestionTypes();
    const customType = types.find(t => t.id === q.type);
    if (customType) return customType.choices || [];
    if (q.type === 'marubatsu') return ['○', '✕'];
    if (q.type === 'choice3') return ['A', 'B', 'C'];
    if (q.type === 'choice4' || q.type === 'sort4') return ['A', 'B', 'C', 'D'];
    if (q.type === 'free') return [];
    if (q.choices && q.choices.length > 0) return q.choices;
    return [];
  }

  exportQuestionsCSV() {
    const headers = ['ID', '番号', '問題文', '種類', '選択肢', '正解', 'ポイント', '採点対象', '減点有効', '減点ポイント'];
    const rows = (this.state.questions || []).map(q => {
      const choices = (this.getQuestionChoices(q) || []).join(';');
      return [
        q.id,
        `"${(q.title || '').replace(/"/g, '""')}"`,
        `"${(q.text || '').replace(/"/g, '""')}"`,
        `"${(q.type || '').replace(/"/g, '""')}"`,
        `"${choices.replace(/"/g, '""')}"`,
        `"${(q.correctAnswer || '').replace(/"/g, '""')}"`,
        q.points || 0,
        q.targetScope || 'individual',
        q.hasPenalty ? 'true' : 'false',
        q.penaltyPoints ?? 10
      ].join(',');
    });
    return '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  }

  importQuestionsCSV(csvString) {
    try {
      const clean = csvString.replace(/^\uFEFF/, '');
      if (!clean) return false;

      // Parse the entire file rather than splitting on newlines first: quoted
      // question text may legitimately contain commas, quotes, or line breaks.
      const parseCSV = (text) => {
        const rows = [];
        let row = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < text.length; i++) {
          const char = text[i];
          if (char === '"') {
            if (inQuotes && text[i + 1] === '"') {
              cur += '"';
              i++;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (char === ',' && !inQuotes) {
            row.push(cur);
            cur = '';
          } else if ((char === '\n' || char === '\r') && !inQuotes) {
            if (char === '\r' && text[i + 1] === '\n') i++;
            row.push(cur);
            if (row.some(value => value !== '')) rows.push(row);
            row = [];
            cur = '';
          } else {
            cur += char;
          }
        }
        row.push(cur);
        if (row.some(value => value !== '')) rows.push(row);
        return rows;
      };

      const rows = parseCSV(clean);
      if (rows.length <= 1) return false;

      const questions = [];
      for (let i = 1; i < rows.length; i++) {
        const cols = rows[i];
        if (cols.length >= 2) {
          const id = cols[0]?.trim() || ('q-' + Date.now() + i);
          if (!this.isSafeId(id)) return false;
          const title = cols[1]?.trim() || `第${i}問`;
          const text = cols[2]?.trim() || '';
          const type = cols[3]?.trim() || 'marubatsu';
          const choices = cols[4] ? cols[4].split(';').map(s => s.trim()).filter(Boolean) : [];
          const correctAnswer = cols[5]?.trim() || '';
          const points = Number(cols[6]) || 10;
          const targetScope = cols[7]?.trim() === 'team' ? 'team' : 'individual';
          const hasPenalty = cols[8]?.trim().toLowerCase() === 'true';
          const penaltyPoints = Number(cols[9]);

          questions.push({
            id,
            title,
            text,
            type,
            choices,
            correctAnswer,
            points,
            targetScope,
            hasPenalty,
            penaltyPoints: Number.isFinite(penaltyPoints) ? penaltyPoints : 10
          });
        }
      }

      if (questions.length > 0) {
        this.state.questions = questions;
        if (!this.state.questions.some(q => q.id === this.state.currentQuestionId)) {
          this.state.currentQuestionId = this.state.questions[0]?.id || '';
        }
        this.saveState();
        return true;
      }
    } catch (e) {
      console.error('Failed to import questions CSV', e);
    }
    return false;
  }

  exportFullBackupJSON() {
    return JSON.stringify({
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      state: this.state
    }, null, 2);
  }

  importFullBackupJSON(jsonString) {
    try {
      const data = JSON.parse(jsonString);
      if (data && typeof data === 'object') {
        const targetState = data.state || data;
        if (!this.isValidState(targetState)) return false;
        this.state = this.mergeWithDefault(targetState);
        this.saveState();
        return true;
      }
    } catch (e) {
      console.error('Import failed', e);
    }
    return false;
  }

  importState(jsonString) {
    return this.importFullBackupJSON(jsonString);
  }
}

// Utility: HTML Escaper
window.escapeHTML = function(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

// Instantiate global store
window.QuizKnockerStore = QuizKnockerStore;
window.QuizeKnockerStore = QuizKnockerStore;
window.store = new QuizKnockerStore();
