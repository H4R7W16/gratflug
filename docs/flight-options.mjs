export function readFlightOptions(params) {
  return {
    activity: params.get('flug')==='frei' ? 'free' : 'gates',
    exitId: params.get('absprung') || 'hoch',
    routeId: params.get('route') || 'klassisch',
    heightAssist: params.get('hilfe')==='an'
  };
}

export function writeFlightOptions(url, {activity,exitId,heightAssist,routeId}) {
  const params=url.searchParams;
  for (const key of ['flug','absprung','hilfe','route']) params.delete(key);
  if (activity==='free') {
    params.set('flug','frei');
    if (exitId && exitId!=='hoch') params.set('absprung',exitId);
    if (heightAssist) params.set('hilfe','an');
  } else if (routeId && routeId!=='klassisch') params.set('route',routeId);
  return url;
}
