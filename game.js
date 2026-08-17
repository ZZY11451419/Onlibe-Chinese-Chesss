(function() {
  'use strict';

  // ========== 常量与配置 ==========
  const BOARD_COLS = 9;   // 标准坐标 X: 0~8
  const BOARD_ROWS = 10;  // 标准坐标 Y: 0~9

  // 棋子内部类型 -> 显示文字
  const PIECE_CHARS = {
    king:    { red: '帅', black: '将' },
    advisor: { red: '仕', black: '士' },
    bishop:  { red: '相', black: '象' },
    knight:  { red: '马', black: '马' },
    rook:    { red: '车', black: '车' },
    cannon:  { red: '炮', black: '炮' },
    pawn:    { red: '兵', black: '卒' }
  };

  // ========== DOM 引用 ==========
  let boardContainer = null;
  let canvas = null;
  let ctx = null;
  let statusTurnEl = null;
  let statusConnEl = null;
  let messageEl = null;
  let gameResultEl = null;
  let roomIdEl = null;

  // ========== 游戏状态 ==========
  let playerColor = null;       // 'red' | 'black' | null
  let currentTurn = 'red';      // 当前轮到哪一方，初始红方
  let boardState = [];          // 标准坐标二维数组 boardState[Y][X]
  let selectedPiece = null;     // { x, y } 标准坐标
  let connectionState = 'idle'; // 连接状态镜像
  let lastMove = null;          // { from, to } 标准坐标
  let gameOver = false;
  let gameResult = null;        // 'red' | 'black' | 'draw' | null

  // ========== 棋盘绘制尺寸 ==========
  let cellSize = 40;            // 相邻交叉点间距（CSS 像素）
  let margin = 20;              // 棋盘边距
  let cssWidth = 0;
  let cssHeight = 0;

  // ========== 棋盘初始化 ==========
  function initBoard() {
    const board = Array.from({ length: BOARD_ROWS }, () => Array(BOARD_COLS).fill(null));

    // 黑方（上方，标准 Y=0 底线）
    board[0][0] = { color: 'black', type: 'rook' };
    board[0][1] = { color: 'black', type: 'knight' };
    board[0][2] = { color: 'black', type: 'bishop' };
    board[0][3] = { color: 'black', type: 'advisor' };
    board[0][4] = { color: 'black', type: 'king' };
    board[0][5] = { color: 'black', type: 'advisor' };
    board[0][6] = { color: 'black', type: 'bishop' };
    board[0][7] = { color: 'black', type: 'knight' };
    board[0][8] = { color: 'black', type: 'rook' };

    board[2][1] = { color: 'black', type: 'cannon' };
    board[2][7] = { color: 'black', type: 'cannon' };

    board[3][0] = { color: 'black', type: 'pawn' };
    board[3][2] = { color: 'black', type: 'pawn' };
    board[3][4] = { color: 'black', type: 'pawn' };
    board[3][6] = { color: 'black', type: 'pawn' };
    board[3][8] = { color: 'black', type: 'pawn' };

    // 红方（下方，标准 Y=9 底线）
    board[9][0] = { color: 'red', type: 'rook' };
    board[9][1] = { color: 'red', type: 'knight' };
    board[9][2] = { color: 'red', type: 'bishop' };
    board[9][3] = { color: 'red', type: 'advisor' };
    board[9][4] = { color: 'red', type: 'king' };
    board[9][5] = { color: 'red', type: 'advisor' };
    board[9][6] = { color: 'red', type: 'bishop' };
    board[9][7] = { color: 'red', type: 'knight' };
    board[9][8] = { color: 'red', type: 'rook' };

    board[7][1] = { color: 'red', type: 'cannon' };
    board[7][7] = { color: 'red', type: 'cannon' };

    board[6][0] = { color: 'red', type: 'pawn' };
    board[6][2] = { color: 'red', type: 'pawn' };
    board[6][4] = { color: 'red', type: 'pawn' };
    board[6][6] = { color: 'red', type: 'pawn' };
    board[6][8] = { color: 'red', type: 'pawn' };

    return board;
  }

  // ========== 坐标转换 ==========
  function toLocal(x, y) {
    if (playerColor === 'black') {
      return { x: 8 - x, y: 9 - y };
    }
    // 红方或未确定时，本地坐标等于标准坐标
    return { x: x, y: y };
  }

  function toStandard(x, y) {
    if (playerColor === 'black') {
      return { x: 8 - x, y: 9 - y };
    }
    return { x: x, y: y };
  }

  // ========== 规则：路径检查 ==========
  // 返回 from 到 to 之间（不含两端）的棋子数量；如果不是同一直线则返回 -1
  function countPiecesBetween(board, from, to) {
    if (from.x !== to.x && from.y !== to.y) return -1;

    let count = 0;
    if (from.x === to.x) {
      const minY = Math.min(from.y, to.y);
      const maxY = Math.max(from.y, to.y);
      for (let y = minY + 1; y < maxY; y++) {
        if (board[y][from.x] !== null) count++;
      }
    } else {
      const minX = Math.min(from.x, to.x);
      const maxX = Math.max(from.x, to.x);
      for (let x = minX + 1; x < maxX; x++) {
        if (board[from.y][x] !== null) count++;
      }
    }
    return count;
  }

  // ========== 规则：棋子基础走法 ==========
  // 注意：此函数不检查 from 是否有棋子、to 是否为己方棋子，只判断类型相关的路径规则
  function pieceCanMove(board, from, to) {
    const piece = board[from.y][from.x];
    if (!piece) return false;

    const dx = Math.abs(to.x - from.x);
    const dy = Math.abs(to.y - from.y);

    switch (piece.type) {
      case 'rook': {
        if (from.x !== to.x && from.y !== to.y) return false;
        const count = countPiecesBetween(board, from, to);
        return count === 0;
      }

      case 'knight': {
        if (!((dx === 2 && dy === 1) || (dx === 1 && dy === 2))) return false;
        // 马腿检查
        let legX, legY;
        if (dx === 2) {
          legX = from.x + (to.x > from.x ? 1 : -1);
          legY = from.y;
        } else { // dy === 2
          legX = from.x;
          legY = from.y + (to.y > from.y ? 1 : -1);
        }
        return board[legY][legX] === null;
      }

      case 'bishop': {
        if (dx !== 2 || dy !== 2) return false;
        // 不能过河
        if (piece.color === 'red' && to.y < 5) return false;
        if (piece.color === 'black' && to.y > 4) return false;
        // 象眼
        const eyeX = from.x + (to.x > from.x ? 1 : -1);
        const eyeY = from.y + (to.y > from.y ? 1 : -1);
        return board[eyeY][eyeX] === null;
      }

      case 'advisor': {
        if (dx !== 1 || dy !== 1) return false;
        // 九宫范围
        if (piece.color === 'red') {
          return to.x >= 3 && to.x <= 5 && to.y >= 7 && to.y <= 9;
        } else {
          return to.x >= 3 && to.x <= 5 && to.y >= 0 && to.y <= 2;
        }
      }

      case 'king': {
        if (dx + dy !== 1) return false;
        if (piece.color === 'red') {
          return to.x >= 3 && to.x <= 5 && to.y >= 7 && to.y <= 9;
        } else {
          return to.x >= 3 && to.x <= 5 && to.y >= 0 && to.y <= 2;
        }
      }

      case 'cannon': {
        if (from.x !== to.x && from.y !== to.y) return false;
        const target = board[to.y][to.x];
        const count = countPiecesBetween(board, from, to);
        if (target === null) {
          // 非吃子：中间必须无棋子
          return count === 0;
        } else {
          // 吃子：中间必须恰好一个炮架
          return count === 1;
        }
      }

      case 'pawn': {
        if (dx + dy !== 1) return false;
        if (piece.color === 'red') {
          // 红兵向前是 Y 减 1
          if (to.y === from.y - 1 && to.x === from.x) return true;
          // 过河后可左右移动
          if (from.y <= 4 && to.y === from.y && dy === 0 && dx === 1) return true;
          return false;
        } else {
          // 黑卒向前是 Y 加 1
          if (to.y === from.y + 1 && to.x === from.x) return true;
          // 过河后可左右移动
          if (from.y >= 5 && to.y === from.y && dy === 0 && dx === 1) return true;
          return false;
        }
      }

      default:
        return false;
    }
  }

  // ========== 规则：将军判断 ==========
  function isInCheck(board, color) {
    // 找到 color 方 king 位置
    let kingPos = null;
    for (let y = 0; y < BOARD_ROWS; y++) {
      for (let x = 0; x < BOARD_COLS; x++) {
        const p = board[y][x];
        if (p && p.color === color && p.type === 'king') {
          kingPos = { x, y };
          break;
        }
      }
      if (kingPos) break;
    }
    if (!kingPos) return false;

    // 检查对方所有棋子是否能攻击到 kingPos
    const enemyColor = color === 'red' ? 'black' : 'red';
    for (let y = 0; y < BOARD_ROWS; y++) {
      for (let x = 0; x < BOARD_COLS; x++) {
        const p = board[y][x];
        if (p && p.color === enemyColor) {
          // 注意：pieceCanMove 用于攻击判断时，目标位置是对方 king，符合炮的吃子规则
          if (pieceCanMove(board, { x, y }, kingPos)) {
            return true;
          }
        }
      }
    }

    // 飞将检查：双方 king 同列且中间无棋子
    const enemyKingPos = findKing(board, enemyColor);
    if (enemyKingPos && enemyKingPos.x === kingPos.x) {
      const minY = Math.min(kingPos.y, enemyKingPos.y);
      const maxY = Math.max(kingPos.y, enemyKingPos.y);
      let blocked = false;
      for (let y = minY + 1; y < maxY; y++) {
        if (board[y][kingPos.x] !== null) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return true;
    }

    return false;
  }

  function findKing(board, color) {
    for (let y = 0; y < BOARD_ROWS; y++) {
      for (let x = 0; x < BOARD_COLS; x++) {
        const p = board[y][x];
        if (p && p.color === color && p.type === 'king') {
          return { x, y };
        }
      }
    }
    return null;
  }

  // ========== 规则：移动合法性（不考虑当前回合） ==========
  function isMoveLegal(board, from, to, color) {
    // 坐标范围检查
    if (from.x < 0 || from.x >= BOARD_COLS || from.y < 0 || from.y >= BOARD_ROWS) return false;
    if (to.x < 0 || to.x >= BOARD_COLS || to.y < 0 || to.y >= BOARD_ROWS) return false;

    const piece = board[from.y][from.x];
    if (!piece) return false;
    if (piece.color !== color) return false;

    const target = board[to.y][to.x];
    if (target && target.color === color) return false; // 不能吃己方棋子

    // 基础走法
    if (!pieceCanMove(board, from, to)) return false;

    // 模拟移动
    const tempBoard = board.map(row => row.slice());
    tempBoard[to.y][to.x] = piece;
    tempBoard[from.y][from.x] = null;

    // 移动后己方不能被将军（包括飞将）
    if (isInCheck(tempBoard, color)) return false;

    return true;
  }

  // ========== 规则：对外 validateMove ==========
  function validateMove(from, to) {
    if (gameOver) return false;
    if (!from || !to) return false;
    // 当前轮次检查
    const piece = boardState[from.y]?.[from.x];
    if (!piece || piece.color !== currentTurn) return false;
    return isMoveLegal(boardState, from, to, currentTurn);
  }

  // ========== 规则：是否存在合法移动 ==========
  function hasAnyLegalMove(board, color) {
    for (let y = 0; y < BOARD_ROWS; y++) {
      for (let x = 0; x < BOARD_COLS; x++) {
        const p = board[y][x];
        if (p && p.color === color) {
          const from = { x, y };
          for (let ty = 0; ty < BOARD_ROWS; ty++) {
            for (let tx = 0; tx < BOARD_COLS; tx++) {
              const to = { x: tx, y: ty };
              if (isMoveLegal(board, from, to, color)) {
                return true;
              }
            }
          }
        }
      }
    }
    return false;
  }

  // ========== 规则：应用移动 ==========
  function applyMove(from, to) {
    const piece = boardState[from.y][from.x];
    if (!piece) return;

    // 更新棋盘状态
    boardState[to.y][to.x] = piece;
    boardState[from.y][from.x] = null;

    lastMove = { from, to };

    // 切换回合
    currentTurn = currentTurn === 'red' ? 'black' : 'red';

    // 检查游戏结束
    if (!hasAnyLegalMove(boardState, currentTurn)) {
      gameOver = true;
      const checked = isInCheck(boardState, currentTurn);
      const winner = currentTurn === 'red' ? 'black' : 'red';
      gameResult = checked ? winner : winner; // 将死或困毙均为对方胜
    }

    selectedPiece = null;
    renderBoard();
    updateUI();
  }

  // ========== 网络桥接 ==========
  function setupNetwork() {
    if (typeof window.Network === 'undefined') {
      console.warn('Network 对象未找到，网络功能不可用');
      return;
    }

    window.Network.onConnectionStateChange(function(state) {
      connectionState = state;
      if (state === 'disconnected') {
        gameOver = true; // 断线暂停
      }
      updateUI();
    });

    window.Network.onRoomReady(function(assignedColor) {
      // 优先使用回调参数，否则尝试从 Network 获取
      let color = assignedColor;
      if (!color) {
        if (typeof window.Network.getPlayerColor === 'function') {
          color = window.Network.getPlayerColor();
        } else if (typeof window.Network.isHost === 'function') {
          color = window.Network.isHost() ? 'red' : 'black';
        } else {
          color = 'red'; // 默认
        }
      }
      playerColor = color;
      currentTurn = 'red'; // 红方先手
      gameOver = false;
      gameResult = null;
      lastMove = null;
      selectedPiece = null;
      renderBoard();
      updateUI();
    });

    window.Network.onMove(function(move) {
      handleRemoteMove(move);
    });

    window.Network.onError(function(err) {
      showMessage('网络错误: ' + err);
    });
  }

  // ========== 处理远端移动 ==========
  function handleRemoteMove(move) {
    if (gameOver || connectionState !== 'connected') return;
    if (!move || move.type !== 'move') return;
    const from = move.from;
    const to = move.to;
    if (!from || !to || 
        from.x < 0 || from.x >= BOARD_COLS || from.y < 0 || from.y >= BOARD_ROWS ||
        to.x < 0 || to.x >= BOARD_COLS || to.y < 0 || to.y >= BOARD_ROWS) {
      return; // 非法消息忽略
    }
    if (validateMove(from, to)) {
      applyMove(from, to);
    } else {
      // 非法移动，忽略
    }
  }

  // ========== 点击处理 ==========
  function handleCanvasClick(event) {
    if (gameOver || connectionState !== 'connected' || playerColor === null) return;

    const rect = canvas.getBoundingClientRect();
    const cssX = event.clientX - rect.left;
    const cssY = event.clientY - rect.top;

    // 计算最近的本地交叉点
    const localX = Math.round((cssX - margin) / cellSize);
    const localY = Math.round((cssY - margin) / cellSize);

    // 边界检查
    if (localX < 0 || localX >= BOARD_COLS || localY < 0 || localY >= BOARD_ROWS) return;

    const std = toStandard(localX, localY);
    handleClick(std.x, std.y);
  }

  // ========== 对外 handleClick ==========
  function handleClick(x, y) {
    if (gameOver || connectionState !== 'connected' || playerColor === null) return;
    if (currentTurn !== playerColor) {
      showMessage('还没轮到您走棋');
      return;
    }

    const clickedPiece = boardState[y][x];

    if (selectedPiece === null) {
      // 第一次选择
      if (clickedPiece && clickedPiece.color === playerColor) {
        selectedPiece = { x, y };
        renderBoard();
      }
    } else {
      // 已选中棋子
      if (selectedPiece.x === x && selectedPiece.y === y) {
        // 取消选中
        selectedPiece = null;
        renderBoard();
      } else if (clickedPiece && clickedPiece.color === playerColor) {
        // 切换选中
        selectedPiece = { x, y };
        renderBoard();
      } else {
        // 尝试移动
        const from = { x: selectedPiece.x, y: selectedPiece.y };
        const to = { x, y };
        if (validateMove(from, to)) {
          // 发送网络消息
          if (typeof window.Network !== 'undefined' && typeof window.Network.sendMove === 'function') {
            window.Network.sendMove({ type: 'move', from, to });
          }
          // 本地立即应用
          applyMove(from, to);
          showMessage('');
        } else {
          showMessage('非法移动');
          // 保持选中状态，方便重新选择目标
          renderBoard();
        }
      }
    }
    updateUI();
  }

  // ========== 渲染 ==========
  function renderBoard() {
    if (!canvas || !ctx) return;

    // 计算尺寸
    const containerWidth = boardContainer.clientWidth || 360;
    margin = Math.max(10, containerWidth * 0.04);
    cellSize = (containerWidth - 2 * margin) / 8;
    cssWidth = cellSize * 8 + 2 * margin;
    cssHeight = cellSize * 9 + 2 * margin;

    // 设置 canvas 尺寸（考虑 devicePixelRatio）
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = cssWidth + 'px';
    canvas.style.height = cssHeight + 'px';
    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 清空
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    // 背景
    ctx.fillStyle = '#f0d9b5';
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    // 绘制网格线
    ctx.strokeStyle = '#5b3a1a';
    ctx.lineWidth = 1;

    // 横线
    for (let row = 0; row < BOARD_ROWS; row++) {
      const y = margin + row * cellSize;
      ctx.beginPath();
      ctx.moveTo(margin, y);
      ctx.lineTo(margin + 8 * cellSize, y);
      ctx.stroke();
    }

    // 竖线（河界处断开）
    for (let col = 0; col < BOARD_COLS; col++) {
      const x = margin + col * cellSize;
      // 上半段 (Y=0 到 Y=4)
      ctx.beginPath();
      ctx.moveTo(x, margin);
      ctx.lineTo(x, margin + 4 * cellSize);
      ctx.stroke();
      // 下半段 (Y=5 到 Y=9)
      ctx.beginPath();
      ctx.moveTo(x, margin + 5 * cellSize);
      ctx.lineTo(x, margin + 9 * cellSize);
      ctx.stroke();
    }

    // 外边框加粗
    ctx.lineWidth = 2;
    ctx.strokeRect(margin, margin, 8 * cellSize, 9 * cellSize);
    ctx.lineWidth = 1;

    // 九宫斜线（本地坐标固定：上方 Y=0..2，下方 Y=7..9）
    drawPalaceDiagonals(0, 2);
    drawPalaceDiagonals(7, 9);

    // 河界文字（可选）
    ctx.fillStyle = '#5b3a1a';
    ctx.font = `${cellSize * 0.5}px "KaiTi", "STKaiti", "SimKai", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const riverY = margin + 4.5 * cellSize;
    ctx.fillText('楚 河', margin + 2 * cellSize, riverY);
    ctx.fillText('汉 界', margin + 6 * cellSize, riverY);

    // 最后一步高亮
    if (lastMove) {
      const fromLocal = toLocal(lastMove.from.x, lastMove.from.y);
      const toLocal = toLocal(lastMove.to.x, lastMove.to.y);
      ctx.fillStyle = 'rgba(255, 200, 0, 0.4)';
      ctx.beginPath();
      ctx.arc(margin + fromLocal.x * cellSize, margin + fromLocal.y * cellSize, cellSize * 0.25, 0, 2 * Math.PI);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(margin + toLocal.x * cellSize, margin + toLocal.y * cellSize, cellSize * 0.25, 0, 2 * Math.PI);
      ctx.fill();
    }

    // 绘制棋子
    for (let y = 0; y < BOARD_ROWS; y++) {
      for (let x = 0; x < BOARD_COLS; x++) {
        const piece = boardState[y][x];
        if (piece) {
          const local = toLocal(x, y);
          drawPiece(local.x, local.y, piece);
        }
      }
    }

    // 选中高亮
    if (selectedPiece) {
      const local = toLocal(selectedPiece.x, selectedPiece.y);
      ctx.strokeStyle = '#ff0000';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(margin + local.x * cellSize, margin + local.y * cellSize, cellSize * 0.45, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#5b3a1a';
    }
  }

  function drawPalaceDiagonals(localTopRow, localBottomRow) {
    const leftX = margin + 3 * cellSize;
    const rightX = margin + 5 * cellSize;
    const topY = margin + localTopRow * cellSize;
    const bottomY = margin + localBottomRow * cellSize;

    ctx.strokeStyle = '#5b3a1a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftX, topY);
    ctx.lineTo(rightX, bottomY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rightX, topY);
    ctx.lineTo(leftX, bottomY);
    ctx.stroke();
  }

  function drawPiece(localX, localY, piece) {
    const cx = margin + localX * cellSize;
    const cy = margin + localY * cellSize;
    const radius = cellSize * 0.42;

    // 棋子底色
    ctx.fillStyle = piece.color === 'red' ? '#f8e0c0' : '#e0e0e0';
    ctx.strokeStyle = piece.color === 'red' ? '#b03030' : '#303030';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();

    // 文字
    ctx.fillStyle = piece.color === 'red' ? '#c00000' : '#000000';
    ctx.font = `bold ${cellSize * 0.55}px "KaiTi", "STKaiti", "SimKai", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(PIECE_CHARS[piece.type][piece.color], cx, cy);
  }

  // ========== UI 更新 ==========
  function updateUI() {
    if (statusTurnEl) {
      statusTurnEl.textContent = currentTurn === 'red' ? '红方回合' : '黑方回合';
    }
    if (statusConnEl) {
      const connMap = {
        idle: '未连接',
        creating: '创建中...',
        waiting: '等待加入...',
        connecting: '连接中...',
        connected: '已连接',
        disconnected: '已断开',
        error: '连接错误'
      };
      statusConnEl.textContent = connMap[connectionState] || connectionState;
    }
    if (gameResultEl) {
      if (gameOver) {
        gameResultEl.textContent = gameResult === 'red' ? '红方胜' : gameResult === 'black' ? '黑方胜' : '对局结束';
      } else {
        gameResultEl.textContent = '';
      }
    }
  }

  function showMessage(msg) {
    if (messageEl) {
      messageEl.textContent = msg;
    }
  }

  // ========== 初始化 ==========
  function init() {
    boardContainer = document.getElementById('board');
    statusTurnEl = document.getElementById('turnStatus');
    statusConnEl = document.getElementById('connectionStatus');
    messageEl = document.getElementById('message');
    gameResultEl = document.getElementById('gameResult');
    roomIdEl = document.getElementById('roomId');

    if (!boardContainer) {
      console.error('找不到棋盘容器 #board');
      return;
    }

    // 创建 canvas
    canvas = document.createElement('canvas');
    canvas.id = 'board-canvas';
    canvas.style.touchAction = 'manipulation'; // 避免双击缩放
    boardContainer.appendChild(canvas);
    ctx = canvas.getContext('2d');

    // 初始化棋盘状态
    boardState = initBoard();
    currentTurn = 'red';
    selectedPiece = null;
    gameOver = false;
    gameResult = null;
    lastMove = null;

    // 事件监听（click + touch）
    canvas.addEventListener('click', handleCanvasClick);
    canvas.addEventListener('touchstart', function(e) {
      e.preventDefault(); // 防止滚动
      if (e.touches.length === 1) {
        const touch = e.touches[0];
        const mouseEvent = new MouseEvent('click', {
          clientX: touch.clientX,
          clientY: touch.clientY
        });
        canvas.dispatchEvent(mouseEvent);
      }
    }, { passive: false });

    // 注册网络回调
    setupNetwork();

    // 初始渲染
    renderBoard();
    updateUI();
  }

  // ========== 暴露接口 ==========
  window.Game = {
    renderBoard,
    handleClick,
    validateMove,
    applyMove,
    init,
    getState: function() {
      return {
        playerColor,
        currentTurn,
        boardState,
        selectedPiece,
        connectionState,
        lastMove,
        gameOver,
        gameResult
      };
    }
  };

  // ========== 自动初始化 ==========
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();