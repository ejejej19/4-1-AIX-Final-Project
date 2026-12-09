// 簡單的事件匯流排：模組之間只透過事件溝通，避免互相 import。
//
// 事件一覽（payload 形狀見 docs/ARCHITECTURE.md）：
//   phase:change    { phase, prevPhase, levelIndex }
//   action:change   { action, prevAction }          ← detection 發出（stable 動作改變時）
//   calibration:pass { action, done, total }        ← game 發出（動作測試通過一個動作）
//   npc:warning     { who }                         ← game 發出
//   npc:enter       { who }
//   npc:leave       { who }
//   score:add       { amount, total, reason }
//   score:penalty   { amount, total, reason }
//   player:caught   { by }
//   game:end        { ending, score }
//   detector:mode   { mode }                        ← 'model' | 'keyboard'

export class EventBus {
  constructor() {
    this._handlers = new Map();
  }

  on(type, handler) {
    if (!this._handlers.has(type)) this._handlers.set(type, new Set());
    this._handlers.get(type).add(handler);
    return () => this.off(type, handler);
  }

  off(type, handler) {
    this._handlers.get(type)?.delete(handler);
  }

  emit(type, payload = {}) {
    const set = this._handlers.get(type);
    if (!set) return;
    for (const handler of [...set]) {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[events] handler for "${type}" failed`, err);
      }
    }
  }
}
