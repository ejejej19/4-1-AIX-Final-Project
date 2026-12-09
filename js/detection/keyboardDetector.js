// =============================================================
// 鍵盤模擬動作（不需要攝影機與模型）
//
// 按鍵對應來自 config.ACTION_META[*].key（1 伸懶腰、2 偷吃零食、
// 3 打字、4 講電話、0 無動作）。按一下就「鎖定」該動作，直到按下
// 另一個動作鍵為止（不用一直按著）。信心值固定為 1。
// 純邏輯，不碰 DOM。
// =============================================================

/**
 * @param {{ config: object }} options
 */
export function createKeyboardDetector({ config }) {
  const meta = config.ACTION_META;
  const actionIds = Object.keys(meta);
  const idle = meta.idle ? 'idle' : actionIds[0];

  // key → action id
  const keyMap = new Map();
  for (const id of actionIds) {
    const key = meta[id].key;
    if (key !== undefined && key !== null && key !== '') keyMap.set(String(key), id);
  }

  let current = idle;

  return {
    /** 按鍵是否為動作鍵；是的話鎖定該動作並回傳 true */
    handleKey(key) {
      const id = keyMap.get(String(key));
      if (!id) return false;
      current = id;
      return true;
    },

    /** 目前鎖定的 raw 動作 */
    getRawAction() {
      return current;
    },

    /** 與模型輸出同形狀：rawAction、confidence、probabilities（one-hot） */
    getResult() {
      const probabilities = {};
      for (const id of actionIds) probabilities[id] = id === current ? 1 : 0;
      return { rawAction: current, confidence: 1, probabilities };
    },

    reset() {
      current = idle;
    },

    /** 讀取用：key → action id */
    keyMap,
  };
}
