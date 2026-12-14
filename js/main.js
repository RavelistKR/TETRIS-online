window.addEventListener('DOMContentLoaded', function () {
  setupModeButtons();
  applyShowNextUI();
  applyDeviceModeUI();

  function handleViewportChange() {
    if (App.active) {
      resizeBoards();
    }
  }

  window.addEventListener('resize', handleViewportChange);
  window.addEventListener('orientationchange', function () {
    setTimeout(handleViewportChange, 200);
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', handleViewportChange);
  }

  // 탭을 벗어나면 자동 일시정지한다. 온라인 대전은 상대가 계속 플레이하므로 제외.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && App.active && !App.paused && App.mode !== 'online') {
      openPause();
    }
  });

  showScreen('modeScreen');
});
