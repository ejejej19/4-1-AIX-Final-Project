// 非同步載入圖片素材；檔案不存在時保持 null，由 renderer 畫佔位圖

export function loadAssets(p, config) {
  const paths = config?.ASSETS?.images || {};
  const images = {};
  const status = {}; // name → 'loading' | 'loaded' | 'missing'
  const missing = [];
  let pending = 0;

  const settle = () => {
    pending -= 1;
    if (pending === 0 && missing.length) {
      console.info(`[assets] 找不到圖片，改用佔位圖：${missing.join(', ')}`);
    }
  };

  for (const [name, path] of Object.entries(paths)) {
    images[name] = null;
    status[name] = 'loading';
    pending += 1;
    const fail = () => {
      if (status[name] !== 'loading') return;
      status[name] = 'missing';
      missing.push(name);
      settle();
    };
    const load = () => {
      try {
        p.loadImage(
          path,
          (img) => {
            if (status[name] !== 'loading') return;
            images[name] = img;
            status[name] = 'loaded';
            settle();
          },
          fail,
        );
      } catch {
        fail();
      }
    };
    // 先用 HEAD 確認檔案存在，避免 p5 對缺檔重複請求與警告；HEAD 不支援時直接載入
    if (typeof fetch === 'function') {
      fetch(path, { method: 'HEAD', cache: 'no-store' })
        .then((res) => (res.ok ? load() : fail()))
        .catch(load);
    } else {
      load();
    }
  }

  return {
    images,
    isLoaded(name) {
      const img = images[name];
      return status[name] === 'loaded' && !!img && img.width > 1;
    },
  };
}
