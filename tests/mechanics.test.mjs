import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// 브라우저 전역 스크립트들을 DOM 없이 불러오기 위한 최소 스텁.
function loadGame() {
  const listeners = {};
  const context = vm.createContext({
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    sfx: new Proxy({}, { get: () => () => {} }),
    showToast: () => {},
    grantRandomItem: (board) => { board.item = 'bomb'; },
    sendGarbageToOpponent: () => {},
    document: {
      addEventListener: (type, fn) => { listeners[type] = fn; },
      removeEventListener: () => {},
      getElementById: () => null,
    },
    window: {
      addEventListener: () => {},
      removeEventListener: () => {},
    },
  });
  for (const file of ['constants.js', 'pieces.js', 'mechanics.js', 'controls.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), context, { filename: file });
  }
  // const로 선언된 전역은 컨텍스트 객체에 붙지 않으므로 명시적으로 노출한다.
  vm.runInContext(
    'globalThis.App = App; globalThis.ROWS = ROWS; globalThis.PIECE_ROTATIONS = PIECE_ROTATIONS;' +
    'App.mode = "solo"; App.active = true;',
    context
  );
  return { ctx: context, listeners };
}

function freshBoard(ctx) {
  const board = ctx.createBoard('p1');
  ctx.spawnPiece(board);
  return board;
}

test('7-bag: 한 봉지에 7종 블록이 한 번씩 들어간다', () => {
  const { ctx } = loadGame();
  assert.deepEqual([...ctx.makeBag()].sort(), ['I', 'J', 'L', 'O', 'S', 'T', 'Z']);
});

test('하드드롭: 바닥에 고정되고 거리만큼 점수가 오른다', () => {
  const { ctx } = loadGame();
  const board = freshBoard(ctx);
  const startY = board.current.y;
  ctx.hardDrop(board);
  const filled = board.grid.flat().filter(Boolean).length;
  assert.equal(filled, 4);
  assert.ok(board.score > 0);
  assert.ok(board.current.y <= startY + 1); // 다음 블록이 새로 스폰됨
});

test('콤보: 연속 줄 제거에 보너스가 붙고, 못 지우면 끊긴다', () => {
  const { ctx } = loadGame();
  const board = freshBoard(ctx);
  ctx.handleLinesCleared(board, 1);
  assert.equal(board.score, 100);
  ctx.handleLinesCleared(board, 1);
  assert.equal(board.score, 100 + 100 + 50); // 두 번째는 콤보 보너스 50
  // 줄을 지우지 못하고 고정하면 콤보 초기화
  board.current = { type: 'O', rot: 0, x: 3, y: 20, cells: ctx.PIECE_ROTATIONS.O[0] };
  ctx.lockPiece(board);
  assert.equal(board.combo, -1);
});

test('back-to-back: 테트리스 연속 성공 시 1.5배', () => {
  const { ctx } = loadGame();
  const board = freshBoard(ctx);
  ctx.handleLinesCleared(board, 4);
  assert.equal(board.score, 800);
  ctx.handleLinesCleared(board, 4);
  // 800 + (1200 + 콤보 50)
  assert.equal(board.score, 800 + 1200 + 50);
  assert.equal(board.backToBack, true);
  ctx.handleLinesCleared(board, 1);
  assert.equal(board.backToBack, false);
});

test('가비지: 비정상 개수는 보드 높이로 제한되고 음수는 무시된다', () => {
  const { ctx } = loadGame();
  const board = freshBoard(ctx);
  ctx.addGarbageLines(board, -5);
  assert.equal(board.grid.flat().filter(Boolean).length, 0);
  ctx.addGarbageLines(board, 9999);
  assert.equal(board.grid.length, ctx.ROWS ?? 25);
});

test('가비지: 방어막이 있으면 한 번 막는다', () => {
  const { ctx } = loadGame();
  const board = freshBoard(ctx);
  board.shield = 1;
  ctx.addGarbageLines(board, 2);
  assert.equal(board.shield, 0);
  assert.equal(board.grid.flat().filter(Boolean).length, 0);
});

test('홀드 교체: 스폰 위치가 막혀 있으면 게임 오버', () => {
  const { ctx } = loadGame();
  const board = freshBoard(ctx);
  board.hold = 'I';
  board.holdUsed = false;
  board.grid[0][3] = 'G'; // I 블록 스폰 셀과 겹치는 위치
  ctx.holdPiece(board);
  assert.equal(board.gameOver, true);
});

test('키 반복: 하드드롭 키를 누르고 있어도 연달아 떨어지지 않는다', () => {
  const { ctx, listeners } = loadGame();
  const board = freshBoard(ctx);
  const keys = { left: 'ArrowLeft', right: 'ArrowRight', soft: 'ArrowDown', hard: 'ArrowUp', cw: 'KeyX', ccw: 'KeyZ', hold: 'KeyC', item: 'ShiftRight', pause: 'Escape' };
  ctx.bindBoardKeys(board, keys, null);
  const ev = (code, repeat) => ({ code, repeat, preventDefault: () => {} });
  listeners.keydown(ev('ArrowUp', true)); // OS 키 반복 이벤트
  assert.equal(board.grid.flat().filter(Boolean).length, 0);
  listeners.keydown(ev('ArrowUp', false)); // 실제 첫 입력
  assert.equal(board.grid.flat().filter(Boolean).length, 4);
  ctx.unbindAllBoardKeys();
});

test('DAS: 같은 방향 키가 반복 전송돼도 즉시 이동은 한 번만', () => {
  const { ctx, listeners } = loadGame();
  const board = freshBoard(ctx);
  const keys = { left: 'ArrowLeft', right: 'ArrowRight', soft: 'ArrowDown', hard: 'ArrowUp', cw: 'KeyX', ccw: 'KeyZ', hold: 'KeyC', item: 'ShiftRight', pause: 'Escape' };
  ctx.bindBoardKeys(board, keys, null);
  const startX = board.current.x;
  const ev = (code) => ({ code, repeat: false, preventDefault: () => {} });
  listeners.keydown(ev('ArrowLeft'));
  listeners.keydown(ev('ArrowLeft')); // 터치 컨트롤의 반복 전송 흉내
  assert.equal(board.current.x, startX - 1);
  listeners.keyup(ev('ArrowLeft'));
  ctx.unbindAllBoardKeys();
});

test('소프트드롭: 한 칸 내릴 때마다 1점', () => {
  const { ctx, listeners } = loadGame();
  const board = freshBoard(ctx);
  const keys = { left: 'ArrowLeft', right: 'ArrowRight', soft: 'ArrowDown', hard: 'ArrowUp', cw: 'KeyX', ccw: 'KeyZ', hold: 'KeyC', item: 'ShiftRight', pause: 'Escape' };
  ctx.bindBoardKeys(board, keys, null);
  listeners.keydown({ code: 'ArrowDown', repeat: false, preventDefault: () => {} });
  assert.equal(board.score, 1);
  ctx.unbindAllBoardKeys();
});
