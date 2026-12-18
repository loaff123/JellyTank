const paths={
  save:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  chart:'M3 3v17h18M6.5 13l3.7-6 4 8 3.4-6.6 3.3 2.1',
  gel:'M3.3 16.7 5 8.2C5.7 5.3 8 4.3 12 4.3s6.3 1 7 3.9l1.7 8.5C21 18.9 16.4 20 12 20s-9-1.1-8.7-3.3ZM9.2 9.6l-.7 6.6m6.3-6.6.7 6.6M6 7.4c2.6 1.4 9.4 1.4 12 0',
  water:'M2 6c3.5 3.3 6.6-3.2 10 0s6.4-3.3 10 0M2 12c3.5 3.3 6.6-3.2 10 0s6.4-3.3 10 0M2 18c3.5 3.3 6.6-3.2 10 0s6.4-3.3 10 0',
  silent:'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
  volume:'M3 9h4l5-4v14l-5-4H3zM16 9c1.5 2 1.5 4 0 6M19 6q5 6 0 12',
  help:'M2 12a10 10 0 1 1 20 0 10 10 0 1 1-20 0M9.4 9a2.65 2.65 0 1 1 4.4 2C12 12 12 13 12 13.5M12 17h.01',
  full:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  focus:'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3M7 12a5 5 0 1 1 10 0 5 5 0 1 1-10 0',
  cube:'M12 2 3.5 6.7v10L12 22l8.5-5.3v-10L12 2ZM4 7l8 4.8L20 7M12 12v9',
  tune:'M3 6h6m4 0h8M3 12h11m4 0h3M3 18h4m4 0h10M9 4v4m7 2v4m-7 2v4',
  movie:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM10 8.7v6.6L15.5 12z',
  pause:'M7.5 5v14m9-14v14',
  play:'M7 4.5v15l12-7.5z',
  step:'M5 5.5v13l10-6.5zM19 5v14',
  replay:'M4 7.6A9 9 0 1 1 3.3 14M3.6 3v5h5M10 9v6l5-3z',
  reset:'M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8m1-4-4 4 4 4',
  drop:'M12 3v11m-4-4 4 4 4-4M4 18q0 2 8 2t8-2M5 11H3m16 0h2',
  swap:'M3 7h17l-4-4m5 14H4l4 4',
  check:'M4 12.2 9 17 20 6',
  close:'M6 6l12 12M18 6 6 18',
  stop:'M5 5h14v14H5z',
  refresh:'M20.7 11a8.7 8.7 0 1 0-2 7M21 4v7h-6',
  axis:'M12 3v10l-4-4m4 4 4-4M4 19q2-2 4 0t4 0 4 0 4 0'
}
export function icon(name){
  const fill=['play','stop'].includes(name)
  return '<svg class="ico '+name+'" viewBox="0 0 24 24" fill="'+(fill?'currentColor':'none')+'" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(name==='pause'?3.6:1.85)+'" aria-hidden="true"><path d="'+paths[name]+'"/></svg>'
}
export function mountIcons(){
  for(const i of document.querySelectorAll('[data-icon]'))i.outerHTML=icon(i.dataset.icon)
}
