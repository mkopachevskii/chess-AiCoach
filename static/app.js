const PIECES = {
  'P': '♙', 'N': '♘', 'B': '♗', 'R': '♖', 'Q': '♕', 'K': '♔',
  'p': '♟', 'n': '♞', 'b': '♝', 'r': '♜', 'q': '♛', 'k': '♚'
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

let gameState = null;
let selectedSquare = null;
let lastMove = null;
let isBusy = false;
let flipBoard = false;
let pendingPromotion = null;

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
      if (hints.has(sq)) div.classList.add('hint');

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
        const span = document.createElement('span');
        span.className = piece === piece.toUpperCase() ? 'piece-w' : 'piece-b';
        span.textContent = PIECES[piece];
        div.appendChild(span);
      }

      div.onclick = () => handleSquareClick(sq, piece);
      boardEl.appendChild(div);
    });
  });
}

function renderSidebar() {
  if (!gameState) return;
  const turnEl = document.getElementById('turn-text');
  const checkEl = document.getElementById('check-text');

  if (gameState.is_game_over) {
    turnEl.textContent = gameState.status === 'checkmate'
      ? `Мат! Победили ${gameState.turn === 'w' ? 'Чёрные' : 'Белые'}`
      : `Ничья (${gameState.status})`;
  } else {
    turnEl.textContent = `Ход: ${gameState.turn_name}`;
  }

  checkEl.textContent = gameState.is_check && !gameState.is_game_over ? 'ШАХ!' : '';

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
  coachEl.innerHTML = `${evalDesc}. ${bestHint}`;
}

async function refreshEvaluation() {
  try {
    const res = await fetch('/api/game/evaluate');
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
    { role: 'q', label: isWhite ? '♕' : '♛', title: 'Ферзь' },
    { role: 'r', label: isWhite ? '♖' : '♜', title: 'Ладья' },
    { role: 'b', label: isWhite ? '♗' : '♝', title: 'Слон' },
    { role: 'n', label: isWhite ? '♘' : '♞', title: 'Конь' },
  ];

  options.forEach(opt => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'promo-btn';
    btn.textContent = opt.label;
    btn.title = opt.title;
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
  const autoBot = document.getElementById('auto-bot-toggle').checked;
  const botSide = getBotSide();
  if (!autoBot || !botSide || gameState.is_game_over || gameState.turn !== botSide) return;
  await triggerBotMove();
}

async function sendMove(uci) {
  if (isBusy) return;
  isBusy = true;
  renderSidebar();
  let moveAccepted = false;
  try {
    const res = await fetch('/api/game/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ move: uci })
    });
    if (res.ok) {
      gameState = await res.json();
      lastMove = { from: uci.slice(0, 2), to: uci.slice(2, 4) };
      renderBoard();
      renderSidebar();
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
  if (isBusy || gameState.is_game_over) return;
  isBusy = true;
  selectedSquare = null;
  renderBoard();
  renderSidebar();
  try {
    const prevFen = gameState.fen;
    const prevLegal = gameState.legal_moves;
    const skill = parseInt(document.getElementById('skill-select').value, 10);
    const res = await fetch('/api/game/bot-move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skill_level: skill, movetime_sec: 0.25 })
    });
    if (res.ok) {
      gameState = await res.json();
      const botUci = findUciFromBoardDiff(prevFen, gameState.fen, prevLegal);
      lastMove = botUci ? { from: botUci.slice(0, 2), to: botUci.slice(2, 4) } : null;
      renderBoard();
      renderSidebar();
      await refreshEvaluation();
    }
  } finally {
    isBusy = false;
    renderSidebar();
  }
}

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
  coachBtn.disabled = true;
  coachEl.textContent = 'Gemini анализирует позицию...';
  try {
    const res = await fetch('/api/game/coach-explain', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      coachEl.textContent = data.explanation;
    } else {
      coachEl.textContent = 'Не удалось получить объяснение от тренера.';
    }
  } catch (e) {
    console.error(e);
    coachEl.textContent = 'Ошибка при обращении к тренеру.';
  } finally {
    coachBtn.disabled = false;
  }
};

document.getElementById('undo-btn').onclick = async () => {
  if (isBusy) return;
  const res = await fetch('/api/game/undo', { method: 'POST' });
  if (res.ok) {
    gameState = await res.json();
    selectedSquare = null;
    lastMove = null;
    renderBoard();
    renderSidebar();
    await refreshEvaluation();
  }
};

document.getElementById('reset-btn').onclick = async () => {
  if (isBusy) return;
  const res = await fetch('/api/game/reset', { method: 'POST' });
  if (res.ok) {
    gameState = await res.json();
    selectedSquare = null;
    lastMove = null;
    renderBoard();
    renderSidebar();
    await refreshEvaluation();
    await maybeAutoBotMove();
  }
};

async function loadState() {
  const res = await fetch('/api/game');
  gameState = await res.json();
  renderBoard();
  renderSidebar();
  await refreshEvaluation();
  await maybeAutoBotMove();
}

loadState();