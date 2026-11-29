export const atlasColumns=2, atlasVisibleRows=3;
export function atlasNeighbor(focus,vertical,direction,count) {
  const row=Math.floor(focus/atlasColumns),column=focus%atlasColumns;
  if(vertical){
    const rows=Math.ceil(count/atlasColumns);
    const nextRow=(row+direction+rows)%rows;
    return Math.min(nextRow*atlasColumns+column,count-1);
  }
  const start=row*atlasColumns;
  const available=Math.min(atlasColumns,count-start);
  return start+(column+direction+available)%available;
}

export function atlasFirstRow(focus,first) {
  const row=Math.floor(focus/atlasColumns);
  return Math.max(row-atlasVisibleRows+1,Math.min(row,first));
}
