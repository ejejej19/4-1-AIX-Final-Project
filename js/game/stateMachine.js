// 階段流程：title → calibration → story → [levelIntro → level] × N → ending → title

export const PHASES = Object.freeze(['title', 'calibration', 'story', 'levelIntro', 'level', 'ending']);

/** 階段長度（毫秒），title 為 Infinity */
export function phaseDurationMs(phase, levelIndex, config) {
  const level = config.LEVELS[levelIndex];
  switch (phase) {
    case 'calibration': return Infinity; // 動作全部通過才結束（見 game/index.js）
    case 'story': return config.TIMING.story * 1000;
    case 'levelIntro': return (level?.introSeconds ?? 0) * 1000;
    case 'level': return (level?.duration ?? 0) * 1000;
    case 'ending': return config.TIMING.ending * 1000;
    default: return Infinity;
  }
}

/** 正常流程的下一個階段（被抓包直接跳 ending 由呼叫端處理） */
export function nextPhase(phase, levelIndex, levelCount) {
  switch (phase) {
    case 'title': return { phase: 'calibration', levelIndex: -1 };
    case 'calibration': return { phase: 'story', levelIndex: -1 };
    case 'story':
      return levelCount > 0 ? { phase: 'levelIntro', levelIndex: 0 } : { phase: 'ending', levelIndex: -1 };
    case 'levelIntro': return { phase: 'level', levelIndex };
    case 'level':
      return levelIndex + 1 < levelCount
        ? { phase: 'levelIntro', levelIndex: levelIndex + 1 }
        : { phase: 'ending', levelIndex };
    case 'ending':
    default:
      return { phase: 'title', levelIndex: -1 };
  }
}
