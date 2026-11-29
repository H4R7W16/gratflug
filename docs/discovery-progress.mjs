const prefix = 'gratflug.discoveries.v1.';

export function createDiscoveryJournal(storageProvider = () => globalThis.localStorage) {
  const remembered = new Set();

  function has(courseId, id) {
    const key = prefix + courseId + '.' + id;
    if (!remembered.has(key)) {
      try { if (storageProvider()?.getItem(key) === '1') remembered.add(key); } catch {}
    }
    return remembered.has(key);
  }

  function record(courseId, id) {
    if (has(courseId, id)) return false;
    const key = prefix + courseId + '.' + id;
    remembered.add(key);
    try { storageProvider()?.setItem(key, '1'); } catch {}
    return true;
  }

  return {has, record};
}
