function bindBoardKeys(board, keys, opponent) {
  // 좌우 이동은 DAS/ARR로 직접 반복한다. 운영체제 키 반복(e.repeat)은 무시한다.
  const held = { dir: 0, dasTimer: null, arrTimer: null };

  function stopAutoShift() {
    held.dir = 0;
    clearTimeout(held.dasTimer);
    clearInterval(held.arrTimer);
    held.dasTimer = null;
    held.arrTimer = null;
  }

  function startAutoShift(dir) {
    if (held.dir === dir) {
      return; // 터치 컨트롤이 같은 키를 반복 전송해도 타이머를 다시 만들지 않는다.
    }
    stopAutoShift();
    held.dir = dir;
    tryMove(board, dir, 0);
    held.dasTimer = setTimeout(function () {
      held.arrTimer = setInterval(function () {
        if (App.active && !App.paused && !board.gameOver) {
          tryMove(board, dir, 0);
        }
      }, ARR_MS);
    }, DAS_MS);
  }

  const handler = function (e) {
    if (board.id === 'p1' && e.code === keys.pause) {
      if (!e.repeat) {
        togglePauseKey();
      }
      e.preventDefault();
      return;
    }

    if (!App.active || App.paused || board.gameOver) {
      return;
    }

    switch (e.code) {
      case keys.left:
        if (!e.repeat) {
          startAutoShift(-1);
        }
        e.preventDefault();
        break;
      case keys.right:
        if (!e.repeat) {
          startAutoShift(1);
        }
        e.preventDefault();
        break;
      case keys.soft:
        // 소프트드롭으로 한 칸 내릴 때마다 1점.
        if (tryMove(board, 0, 1)) {
          board.score += 1;
        }
        e.preventDefault();
        break;
      case keys.hard:
        // 키를 누르고 있어도 다음 블록까지 연달아 떨어지지 않게 한다.
        if (!e.repeat) {
          stopAutoShift();
          hardDrop(board);
        }
        e.preventDefault();
        break;
      case keys.cw:
        if (!e.repeat) {
          tryRotate(board, 1);
        }
        e.preventDefault();
        break;
      case keys.ccw:
        if (!e.repeat) {
          tryRotate(board, -1);
        }
        e.preventDefault();
        break;
      case keys.hold:
        if (!e.repeat) {
          holdPiece(board);
        }
        e.preventDefault();
        break;
      case keys.item:
        e.preventDefault();
        if (!e.repeat) {
          useItemOrShield(board, opponent);
        }
        break;
      default:
        break;
    }
  };

  const keyupHandler = function (e) {
    if ((e.code === keys.left && held.dir === -1) ||
        (e.code === keys.right && held.dir === 1)) {
      stopAutoShift();
    }
  };

  // 창 포커스를 잃으면 keyup을 놓칠 수 있어 자동 이동을 멈춘다.
  const blurHandler = function () {
    stopAutoShift();
  };

  document.addEventListener('keydown', handler);
  document.addEventListener('keyup', keyupHandler);
  window.addEventListener('blur', blurHandler);
  App.keyHandlers.push({
    keydown: handler,
    keyup: keyupHandler,
    blur: blurHandler,
    cleanup: stopAutoShift
  });
}

function unbindAllBoardKeys() {
  App.keyHandlers.forEach(function (entry) {
    if (typeof entry === 'function') {
      document.removeEventListener('keydown', entry);
      return;
    }
    document.removeEventListener('keydown', entry.keydown);
    document.removeEventListener('keyup', entry.keyup);
    window.removeEventListener('blur', entry.blur);
    entry.cleanup();
  });
  App.keyHandlers = [];
}

function useItemOrShield(board, opponent) {
  if (board.item === 'shield') {
    board.item = null;
    board.shield++;
    updateItemSlotUI(board);
    sfx.item();
  } else {
    activateItem(board, opponent);
  }
}

function togglePauseKey() {
  if (!App.active) {
    return;
  }
  if (App.paused) {
    closePause();
  } else {
    openPause();
  }
}

function openPause() {
  App.paused = true;
  document.getElementById('pauseOverlay').style.display = 'flex';
  updateTouchVisibility();
}

function closePause() {
  App.paused = false;
  document.getElementById('pauseOverlay').style.display = 'none';
  updateTouchVisibility();
}

function restartCurrentMatch() {
  showConfirm('현재 게임을 그만두고 다시 시작할까요?', function () {
    closePause();
    document.getElementById('resultOverlay').style.display = 'none';
    startGame(App.mode, App.itemsEnabled);
  });
}

function quitCurrentMatch() {
  showConfirm('게임을 종료하고 모드 선택으로 돌아갈까요?', function () {
    closePause();
    document.getElementById('resultOverlay').style.display = 'none';
    App.active = false;
    unbindAllBoardKeys();
    if (App.mode === 'online') {
      exitOnlineLayout();
      teardownOnline();
    }
    clearBodyModeClass();
    showScreen('modeScreen');
    updateTouchVisibility();
  });
}
