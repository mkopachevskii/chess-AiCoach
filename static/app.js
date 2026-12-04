const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const SESSION_STORAGE_KEY = 'chess_session_id';

function getSessionId() {
  let sid = localStorage.getItem(SESSION_STORAGE_KEY);
  if (!sid) {
    sid = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    localStorage.setItem(SESSION_STORAGE_KEY, sid);
  }
  return sid;
}

async function apiFetch(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = {
    'X-Session-Id': getSessionId(),
    ...(options.headers || {}),
  };

  try {
    return await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function createPieceSvg(pieceChar) {
  const isWhite = pieceChar === pieceChar.toUpperCase();
  const type = pieceChar.toLowerCase();

  const uid = `${isWhite ? 'w' : 'b'}_${type}`;
  const gradId = `modern_grad_${uid}`;

  // Белые — светлый фарфор с тёмным контуром;
  // Чёрные — чистый тёмный силуэт без белой обводки по контуру.
  const topColor = isWhite ? '#fffdf9' : '#3d3834';
  const botColor = isWhite ? '#e2d7c3' : '#141210';
  const stroke = isWhite ? '#211d1a' : 'none';
  const strokeWidth = isWhite ? '2.1' : '0';
  const subStrokeWidth = isWhite ? '1.8' : '0';
  const innerLine = isWhite ? '#2b2622' : '#5e564e';
  const accentFill = isWhite ? '#d6c8b0' : '#4a443e';

  const defs = `
    <defs>
      <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${topColor}"/>
        <stop offset="100%" stop-color="${botColor}"/>
      </linearGradient>
    </defs>
  `;

  const plinth = `
    <path d="M18 33 H32 L33.5 36.2 H16.5 Z" fill="url(#${gradId})" stroke="${stroke}" stroke-width="${subStrokeWidth}" stroke-linejoin="round"/>
    <rect x="13.5" y="36.2" width="23" height="3" rx="1.2" fill="url(#${gradId})" stroke="${stroke}" stroke-width="${subStrokeWidth}"/>
    <rect x="11.5" y="39.5" width="27" height="4.5" rx="1.8" fill="url(#${gradId})" stroke="${stroke}" stroke-width="${strokeWidth}"/>
  `;

  const piecesGeometry = {
    // Пешка
    p: `
      <circle cx="25" cy="14.5" r="6.2" fill="url(#${gradId})" stroke="${stroke}" stroke-width="${strokeWidth}"/>
      <rect x="19.5" y="21.5" width="11" height="2.6" rx="1.2" fill="${accentFill}" stroke="${stroke}" stroke-width="${subStrokeWidth}"/>
      <path d="M20.5 24.1 H29.5 L31.8 33 H18.2 Z" fill="url(#${gradId})" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>
      ${plinth}
    `,

    // Ладья
    r: `
      <path d="M15 11.5 H19.2 V15 H22.9 V11.5 H27.1 V15 H30.8 V11.5 H35 V19.5 L31.5 21.5 V33 H18.5 V21.5 L15 19.5 Z"
            fill="url(#${gradId})" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>
      <line x1="25" y1="22.5" x2="25" y2="31.5" stroke="${innerLine}" stroke-width="1.8" stroke-linecap="round"/>
      ${plinth}
    `,

    // Слон
    b: `
      <circle cx="25" cy="9.5" r="2.6" fill="${accentFill}" stroke="${stroke}" stroke-width="${subStrokeWidth}"/>
      <path d="M25 12.8 C30.5 16.2, 32.5 21.5, 30.5 28.5 L28.5 33 H21.5 L19.5 28.5 C17.5 21.5, 19.5 16.2, 25 12.8 Z"
            fill="url(#${gradId})" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>
      <polygon points="25,16.5 28.2,21 25,25.5 21.8,21" fill="${accentFill}" stroke="${innerLine}" stroke-width="1.5" stroke-linejoin="round"/>
      ${plinth}
    `,

    // Конь
    n: `
      <path d="M22.5 9.5 L25.5 13.8 C30.5 14.2, 34.5 18.2, 34.5 24.8
               C34.5 28.2, 33.2 30.8, 32.2 33 H18.2 L20.2 27.5 C17.2 27, 14.2 25.6, 13.5 23.2
               C12.8 20.6, 15.2 17.8, 19.2 15.5 Z"
            fill="url(#${gradId})" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>
      <circle cx="19.2" cy="19.5" r="1.6" fill="${innerLine}"/>
      <path d="M28.5 16.5 L30.5 31.5" stroke="${innerLine}" stroke-width="1.7" stroke-linecap="round"/>
      ${plinth}
    `,

    // Ферзь
    q: `
      <path d="M13.5 13.5 L18.5 22.5 L25 10.5 L31.5 22.5 L36.5 13.5 L32 29.5 H18 Z"
            fill="url(#${gradId})" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>
      <circle cx="13.5" cy="12.2" r="2" fill="${accentFill}" stroke="${stroke}" stroke-width="${subStrokeWidth}"/>
      <circle cx="25" cy="9.2" r="2.3" fill="${accentFill}" stroke="${stroke}" stroke-width="${subStrokeWidth}"/>
      <circle cx="36.5" cy="12.2" r="2" fill="${accentFill}" stroke="${stroke}" stroke-width="${subStrokeWidth}"/>
      <rect x="18.2" y="29.5" width="13.6" height="2.6" rx="1.2" fill="${accentFill}" stroke="${stroke}" stroke-width="${subStrokeWidth}"/>
      ${plinth}
    `,

    // Король
    k: `
      <path d="M23.5 6.5 H26.5 V9.5 H29.5 V12.5 H26.5 V15.5 H23.5 V12.5 H20.5 V9.5 H23.5 Z"
            fill="${accentFill}" stroke="${stroke}" stroke-width="${subStrokeWidth}" stroke-linejoin="round"/>
      <path d="M17 17.5 H33 L31.2 29.5 H18.8 Z"
            fill="url(#${gradId})" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>
      <line x1="25" y1="19.5" x2="25" y2="27.5" stroke="${innerLine}" stroke-width="1.8" stroke-linecap="round"/>
      <rect x="18.2" y="29.5" width="13.6" height="2.6" rx="1.2" fill="${accentFill}" stroke="${stroke}" stroke-width="${subStrokeWidth}"/>
      ${plinth}
    `,
  };

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 50 50');
  svg.setAttribute('class', `piece-svg ${isWhite ? 'piece-w' : 'piece-b'}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `${defs}${piecesGeometry[type] || ''}`;
  return svg;
}

let gameState = null;
let selectedSquare = null;
let lastMove = null;
let isBusy = false;
let flipBoard = false;
let pendingPromotion = null;
let latestCoachNote = null;
let hintedMoveUci = null;

let soundEnabled = localStorage.getItem('chess_sound_enabled') !== 'false';
let audioCtx = null;
let activityMessage = null;

function clearHint() {
  hintedMoveUci = null;
}

function applySquareHighlights(sqEl, sqName, state) {
  if (!state) return;
  const blunderUci = state.last_move_uci || (lastMove ? `${lastMove.from}${lastMove.to}` : null);
  if (state.was_blunder && blunderUci && blunderUci.slice(2, 4) === sqName) {
    sqEl.classList.add('blunder-target');
  }
  if (hintedMoveUci) {
    if (hintedMoveUci.slice(0, 2) === sqName) sqEl.classList.add('hint-from');
    if (hintedMoveUci.slice(2, 4) === sqName) sqEl.classList.add('hint-to');
  }
}

function getAudioContext() {
  if (!soundEnabled) return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, durationSec, type = 'sine', delaySec = 0, gainPeak = 0.12) {
  const ctx = getAudioContext();
  if (!ctx) return;

  const startTime = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + durationSec + 0.02);
}

function playMoveSound(kind = 'move') {
  if (!soundEnabled) return;
  if (kind === 'capture') {
    playTone(230, 0.11, 'triangle', 0, 0.16);
    playTone(155, 0.12, 'sine', 0.04, 0.14);
  } else if (kind === 'check') {
    playTone(660, 0.09, 'sawtooth', 0, 0.09);
    playTone(880, 0.14, 'triangle', 0.08, 0.11);
  } else if (kind === 'gameover') {
    playTone(523.25, 0.14, 'triangle', 0, 0.12);
    playTone(392.0, 0.16, 'triangle', 0.13, 0.12);
    playTone(329.63, 0.24, 'triangle', 0.27, 0.12);
  } else {
    playTone(440, 0.075, 'sine', 0, 0.11);
  }
}

function countPieces(fen) {
  if (!fen) return 0;
  const boardPart = fen.split(' ')[0] || '';
  return boardPart.replace(/[1-8/]/g, '').length;
}

function playSoundForTransition(prevFen, nextState) {
  if (!nextState) return;
  if (nextState.is_game_over) {
    playMoveSound('gameover');
    return;
  }
  if (nextState.is_check) {
    playMoveSound('check');
    return;
  }
  const isCapture = prevFen && countPieces(nextState.fen) < countPieces(prevFen);
  playMoveSound(isCapture ? 'capture' : 'move');
}

function parseFenBoard(fen) {
  const rows = fen.split(' ')[0].split('/');
  const map = {};
  rows.forEach((row, rIdx) => {
    const rank = 8 - rIdx;
    let fileIdx = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        fileIdx += parseInt(ch, 10);
      } else {
        map[FILES[fileIdx] + rank] = ch;
        fileIdx++;
      }
    }
  });
  return map;
}

function findKingSquare(fen, turn) {
  if (!fen || !turn) return null;
  const targetPiece = turn === 'w' ? 'K' : 'k';
  const boardMap = parseFenBoard(fen);
  for (const [sq, piece] of Object.entries(boardMap)) {
    if (piece === targetPiece) return sq;
  }
  return null;
}

function findUciFromBoardDiff(prevFen, nextFen, legalMoves) {
  if (!prevFen || !nextFen || !Array.isArray(legalMoves)) return null;
  const before = parseFenBoard(prevFen);
  const after = parseFenBoard(nextFen);
  const changedSquares = new Set();

  for (const r of [8, 7, 6, 5, 4, 3, 2, 1]) {
    for (const f of FILES) {
      const sq = f + r;
      if ((before[sq] || null) !== (after[sq] || null)) {
        changedSquares.add(sq);
      }
    }
  }

  return legalMoves.find(uci => {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    return changedSquares.has(from) && changedSquares.has(to);
  }) || null;
}

function setActivity(message) {
  activityMessage = message;
  const banner = document.getElementById('activity-banner');
  const textEl = document.getElementById('activity-text');
  if (!banner || !textEl) return;

  if (message) {
    textEl.textContent = message;
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
}

function updateSoundButton() {
  const btn = document.getElementById('sound-btn');
  if (!btn) return;
  btn.textContent = soundEnabled ? '🔊 Звук' : '🔇 Без звука';
  btn.setAttribute('aria-pressed', String(soundEnabled));
  btn.classList.toggle('muted', !soundEnabled);
}

function renderBoard() {
  if (!gameState) return;
  const boardEl = document.getElementById('board');
  boardEl.innerHTML = '';
  const pieces = parseFenBoard(gameState.fen);

  const hints = new Set();
  if (selectedSquare) {
    gameState.legal_moves.forEach(m => {
      if (m.startsWith(selectedSquare)) hints.add(m.slice(2, 4));
    });
  }

  const kingInDangerSq = (gameState.is_check || gameState.status === 'checkmate')
    ? findKingSquare(gameState.fen, gameState.turn)
    : null;

  const ranks = flipBoard ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const fileIndices = flipBoard ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  ranks.forEach((r, rPos) => {
    fileIndices.forEach((f, fPos) => {
      const sq = FILES[f] + r;
      const isLight = (r + f) % 2 === 1;
      const div = document.createElement('div');
      div.className = `square ${isLight ? 'light' : 'dark'}`;

      if (selectedSquare === sq) div.classList.add('selected');
      if (lastMove && lastMove.from === sq) div.classList.add('last-from');
      if (lastMove && lastMove.to === sq) div.classList.add('last-to');
      if (kingInDangerSq === sq) div.classList.add('in-check');
      if (hints.has(sq)) div.classList.add('hint');
      applySquareHighlights(div, sq, gameState);

      if (fPos === 0) {
        const rankLabel = document.createElement('span');
        rankLabel.className = 'coord-rank';
        rankLabel.textContent = r;
        div.appendChild(rankLabel);
      }
      if (rPos === 7) {
        const fileLabel = document.createElement('span');
        fileLabel.className = 'coord-file';
        fileLabel.textContent = FILES[f];
        div.appendChild(fileLabel);
      }

      const piece = pieces[sq];
      if (piece) {
        div.classList.add('has-piece');
        div.appendChild(createPieceSvg(piece));
      }

      div.onclick = () => handleSquareClick(sq, piece);
      boardEl.appendChild(div);
    });
  });
}

function renderSidebar() {
  if (!gameState) return;
  const turnEl = document.getElementById('turn-text');
  const badgeEl = document.getElementById('status-badge');
  const alertEl = document.getElementById('alert-badge');

  badgeEl.classList.remove('status-check', 'status-mate');
  alertEl.className = 'alert-badge hidden';
  alertEl.textContent = '';

  if (gameState.is_game_over) {
    if (gameState.status === 'checkmate') {
      const winner = gameState.turn === 'w' ? 'Чёрные' : 'Белые';
      turnEl.textContent = `Мат! Победили ${winner}`;
      badgeEl.classList.add('status-mate');
      alertEl.textContent = 'МАТ!';
      alertEl.className = 'alert-badge mate';
    } else {
      turnEl.textContent = `Ничья (${gameState.status})`;
      alertEl.textContent = 'НИЧЬЯ';
      alertEl.className = 'alert-badge mate';
    }
  } else {
    turnEl.textContent = `Ход: ${gameState.turn_name}`;
    if (gameState.is_check) {
      badgeEl.classList.add('status-check');
      alertEl.textContent = 'ШАХ!';
      alertEl.className = 'alert-badge check';
    }
  }

  const historyEl = document.getElementById('history');
  historyEl.innerHTML = '';
  for (let i = 0; i < gameState.history.length; i += 2) {
    const row = document.createElement('div');
    row.className = 'move-row';
    row.innerHTML = `
      <span class="move-num">${i / 2 + 1}.</span>
      <span>${gameState.history[i] || ''}</span>
      <span>${gameState.history[i + 1] || ''}</span>
    `;
    historyEl.appendChild(row);
  }
  historyEl.scrollTop = historyEl.scrollHeight;

  document.getElementById('bot-btn').disabled = isBusy || gameState.is_game_over;
  document.getElementById('undo-btn').disabled = isBusy || gameState.history.length === 0;
  document.getElementById('reset-btn').disabled = isBusy;
  document.getElementById('coach-btn').disabled = isBusy;
  const hintBtnEl = document.getElementById('hint-btn');
  if (hintBtnEl) hintBtnEl.disabled = isBusy || gameState.is_game_over;
}

function renderEvaluation(ev) {
  const barEl = document.getElementById('eval-white');
  const labelEl = document.getElementById('eval-label');
  const coachEl = document.getElementById('coach-text');

  if (!ev) return;

  let whitePercent = 50;
  let labelText = '0.0';
  let evalDesc = 'Равная позиция';

  if (ev.mate_in !== null && ev.mate_in !== undefined) {
    whitePercent = ev.mate_in > 0 ? 98 : 2;
    labelText = `M${Math.abs(ev.mate_in)}`;
    evalDesc = ev.mate_in > 0
      ? `Неизбежный мат белым за ${ev.mate_in} ход(а)`
      : `Неизбежный мат чёрным за ${Math.abs(ev.mate_in)} ход(а)`;
  } else if (ev.score_pawns !== null && ev.score_pawns !== undefined) {
    const p = ev.score_pawns;
    whitePercent = Math.max(5, Math.min(95, 50 + 50 * (2 / (1 + Math.exp(-0.45 * p)) - 1)));
    labelText = p > 0 ? `+${p.toFixed(1)}` : p.toFixed(1);
    if (Math.abs(p) < 0.3) evalDesc = 'Примерное равенство';
    else if (p > 0) evalDesc = `Перевес белых (+${p.toFixed(2)} пешки)`;
    else evalDesc = `Перевес чёрных (${p.toFixed(2)} пешки)`;
  }

  barEl.style.height = `${whitePercent}%`;
  labelEl.textContent = labelText;

  const bestHint = ev.best_move_san ? `Лучший ход: <b>${ev.best_move_san}</b>.` : '';
  const blunderLine = latestCoachNote
    ? `<br><span style="color:#fbbf24;font-weight:600;">${latestCoachNote}</span>`
    : '';
  coachEl.innerHTML = `${evalDesc}. ${bestHint}${blunderLine}`;
}

async function refreshEvaluation() {
  try {
    const res = await apiFetch('/api/game/evaluate');
    if (res.ok) {
      const ev = await res.json();
      renderEvaluation(ev);
    }
  } catch (e) {
    console.error(e);
  }
}

function openPromotionModal(moves) {
  pendingPromotion = moves;
  const isWhite = gameState.turn === 'w';
  const container = document.getElementById('promo-choices');
  container.innerHTML = '';

  const options = [
    { role: 'q', piece: isWhite ? 'Q' : 'q', title: 'Ферзь' },
    { role: 'r', piece: isWhite ? 'R' : 'r', title: 'Ладья' },
    { role: 'b', piece: isWhite ? 'B' : 'b', title: 'Слон' },
    { role: 'n', piece: isWhite ? 'N' : 'n', title: 'Конь' },
  ];

  options.forEach(opt => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'promo-btn';
    btn.title = opt.title;
    btn.appendChild(createPieceSvg(opt.piece));
    btn.onclick = async () => {
      const chosen = pendingPromotion.find(m => m.endsWith(opt.role)) || pendingPromotion[0];
      closePromotionModal();
      selectedSquare = null;
      await sendMove(chosen);
    };
    container.appendChild(btn);
  });

  const modal = document.getElementById('promo-modal');
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
}

function closePromotionModal() {
  pendingPromotion = null;
  const modal = document.getElementById('promo-modal');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
}

async function handleSquareClick(sq, piece) {
  if (isBusy || gameState.is_game_over || pendingPromotion) return;

  if (selectedSquare) {
    const candidate = selectedSquare + sq;
    const matchingMoves = gameState.legal_moves.filter(m => m.startsWith(candidate));

    if (matchingMoves.length > 0) {
      const promoMoves = matchingMoves.filter(m => m.length === 5);
      if (promoMoves.length > 0) {
        openPromotionModal(promoMoves);
        return;
      }
      await sendMove(matchingMoves[0]);
      selectedSquare = null;
      return;
    }
  }

  const isOwnPiece = piece && (
    (gameState.turn === 'w' && piece === piece.toUpperCase()) ||
    (gameState.turn === 'b' && piece === piece.toLowerCase())
  );

  selectedSquare = isOwnPiece ? sq : null;
  renderBoard();
}

function getBotSide() {
  const side = document.getElementById('side-select').value;
  if (side === 'w') return 'b';
  if (side === 'b') return 'w';
  return null;
}

async function maybeAutoBotMove() {
  const toggle = document.getElementById('auto-bot-toggle');
  if (!toggle || !toggle.checked || !gameState || gameState.is_game_over || isBusy) return;
  const botSide = getBotSide();
  if (!botSide || gameState.turn !== botSide) return;
  await triggerBotMove();
}

async function sendMove(uci) {
  if (isBusy) return;
  isBusy = true;
  latestCoachNote = null;
  clearHint();
  renderSidebar();
  let moveAccepted = false;
  const prevFen = gameState ? gameState.fen : null;

  try {
    const res = await apiFetch('/api/game/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ move: uci })
    });
    if (res.ok) {
      gameState = await res.json();
      lastMove = { from: uci.slice(0, 2), to: uci.slice(2, 4) };
      renderBoard();
      renderSidebar();
      playSoundForTransition(prevFen, gameState);
      await refreshEvaluation();
      moveAccepted = true;
    } else {
      const err = await res.json().catch(() => ({}));
      console.error('Move rejected:', res.status, err);
    }
  } finally {
    isBusy = false;
    renderSidebar();
  }

  if (moveAccepted) {
    await maybeAutoBotMove();
  }
}

async function triggerBotMove() {
  if (isBusy || !gameState || gameState.is_game_over) return;
  isBusy = true;
  selectedSquare = null;
  latestCoachNote = null;
  clearHint();
  setActivity('Бот думает...');
  renderBoard();
  renderSidebar();

  try {
    const prevFen = gameState.fen;
    const prevLegal = gameState.legal_moves;
    const skill = parseInt(document.getElementById('skill-select').value, 10);
    const res = await apiFetch('/api/game/bot-move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skill_level: skill, movetime_sec: 0.25 })
    });
    if (res.ok) {
      const data = await res.json();
      gameState = data;
      const botUci = data.last_move_uci || findUciFromBoardDiff(prevFen, gameState.fen, prevLegal);
      lastMove = botUci ? { from: botUci.slice(0, 2), to: botUci.slice(2, 4) } : null;

      if (data.blunder_note) {
        latestCoachNote = data.blunder_note;
      } else if (data.was_blunder) {
        latestCoachNote = 'Упс, я зевнул — посмотри, где можно извлечь выгоду!';
      }

      renderBoard();
      renderSidebar();
      playSoundForTransition(prevFen, gameState);
      await refreshEvaluation();
    } else {
      const err = await res.json().catch(() => ({}));
      console.error('Bot move failed:', res.status, err);
    }
  } finally {
    isBusy = false;
    setActivity(null);
    renderSidebar();
  }
}

async function handleUndo() {
  if (isBusy || !gameState) return;
  clearHint();

  const side = document.getElementById('side-select').value;
  const autoBot = document.getElementById('auto-bot-toggle').checked;
  const isHumanTurnNow =
    (side === 'w' && gameState.turn === 'w') ||
    (side === 'b' && gameState.turn === 'b');

  const steps = autoBot && side !== 'both' && isHumanTurnNow && gameState.history.length >= 2 ? 2 : 1;
  const res = await apiFetch(`/api/game/undo?steps=${steps}`, { method: 'POST' });
  if (res.ok) {
    gameState = await res.json();
    selectedSquare = null;
    lastMove = gameState.last_move_uci
      ? { from: gameState.last_move_uci.slice(0, 2), to: gameState.last_move_uci.slice(2, 4) }
      : null;
    latestCoachNote = null;
    renderBoard();
    renderSidebar();
    await refreshEvaluation();
  }
}

async function handleHint() {
  if (isBusy || !gameState || gameState.is_game_over) return;
  const coachEl = document.getElementById('coach-text');
  isBusy = true;
  renderSidebar();
  try {
    const res = await apiFetch('/api/game/evaluate');
    if (!res.ok) return;
    const ev = await res.json();
    if (!ev.best_move_uci) {
      if (coachEl) coachEl.textContent = 'Для этой позиции подсказка недоступна.';
      return;
    }
    hintedMoveUci = ev.best_move_uci;
    if (coachEl) {
      coachEl.innerHTML = `Сильнейший ход по Stockfish: <b>${ev.best_move_san || ev.best_move_uci}</b>`;
    }
    renderBoard();
  } finally {
    isBusy = false;
    renderSidebar();
  }
}

document.getElementById('sound-btn').onclick = () => {
  soundEnabled = !soundEnabled;
  localStorage.setItem('chess_sound_enabled', String(soundEnabled));
  updateSoundButton();
  if (soundEnabled) {
    playMoveSound('move');
  }
};

document.getElementById('bot-btn').onclick = triggerBotMove;

document.getElementById('flip-btn').onclick = () => {
  flipBoard = !flipBoard;
  renderBoard();
};

document.getElementById('side-select').onchange = async () => {
  const side = document.getElementById('side-select').value;
  if (side === 'b') flipBoard = true;
  else if (side === 'w') flipBoard = false;
  renderBoard();
  await maybeAutoBotMove();
};

document.getElementById('coach-btn').onclick = async () => {
  if (isBusy) return;
  const coachBtn = document.getElementById('coach-btn');
  const coachEl = document.getElementById('coach-text');
  isBusy = true;
  coachBtn.disabled = true;
  clearHint();
  setActivity('Тренер анализирует...');
  renderSidebar();
  coachEl.textContent = 'Gemini анализирует позицию...';
  try {
    const res = await apiFetch('/api/game/coach-explain', { method: 'POST' }, 20000);
    if (res.ok) {
      const data = await res.json();
      latestCoachNote = null;
      coachEl.textContent = data.explanation;
    } else {
      coachEl.textContent = 'Не удалось получить объяснение от тренера.';
    }
  } catch (e) {
    console.error(e);
    coachEl.textContent = 'Ошибка при обращении к тренеру.';
  } finally {
    isBusy = false;
    setActivity(null);
    coachBtn.disabled = false;
    renderSidebar();
  }
};

document.getElementById('hint-btn').onclick = handleHint;
document.getElementById('undo-btn').onclick = handleUndo;

document.getElementById('reset-btn').onclick = async () => {
  if (isBusy) return;
  clearHint();
  const res = await apiFetch('/api/game/reset', { method: 'POST' });
  if (res.ok) {
    gameState = await res.json();
    selectedSquare = null;
    lastMove = null;
    latestCoachNote = null;
    renderBoard();
    renderSidebar();
    await refreshEvaluation();
    await maybeAutoBotMove();
  }
};

async function loadState() {
  updateSoundButton();
  const res = await apiFetch('/api/game');
  gameState = await res.json();
  renderBoard();
  renderSidebar();
  await refreshEvaluation();
  await maybeAutoBotMove();
}

loadState();