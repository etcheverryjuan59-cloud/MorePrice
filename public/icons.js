const paths = {
  bell:'M4 17c2-2 2-4 2-8a6 6 0 0 1 12 0c0 4 0 6 2 8z M10 20a2 2 0 0 0 4 0',
  user:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M3 21a9 7 0 0 1 18 0',
  card:'M2 5h20v14H2z M2 10h20 M5 15h5',
  bars:'M4 20v-5h2v5z M11 20V9h2v11z M18 20V3h2v17z',
  menu:'M3 6h18M3 12h18M3 18h18', dashboard:'M2 11l10-9 10 9 M5 10v11h5v-7h4v7h5V10',
  pos:'M2 3h3l3 12h11l3-9H6 M9 19h1 M18 19h1', box:'m3 7 9-5 9 5-9 5z M3 7v10l9 5 9-5V7 M12 12v10',
  wallet:'M3 6h16v13H3z M3 6l13-4v4 M14 11h7v5h-7z', team:'M3 21v-2a5 5 0 0 1 10 0v2 M8 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 5a4 4 0 0 1 0 7 M16 15a5 5 0 0 1 5 5',
  calendar:'M3 5h18v16H3z M3 10h18 M7 3v4 M17 3v4', exit:'M10 4H4v16h6 M10 12h11 M17 8l4 4-4 4',
  chart:'M3 20h18 M5 15l5-6 4 3 6-8', receipt:'M6 3l2 1 2-1 2 1 2-1 2 1 2-1v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
  alert:'m12 3 10 17H2z M12 9v4 M12 16h.01', clock:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M12 7v6l3 2',
  chevron:'m9 6 6 6-6 6', search:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14 M15 15l6 6',
  check:'m4 12 5 5L20 6', list:'M8 6h13M8 12h13M8 18h13 M3 6h.01M3 12h.01M3 18h.01',
  trend:'M3 17l6-6 4 3 8-9 M15 5h6v6', refresh:'M19 8a8 8 0 1 0 1 8 M19 3v5h-5', bag:'M4 8h16l1 13H3z M8 9V7a4 4 0 0 1 8 0v2'
};
export const icon = name => '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[name]||paths.list)+'"/></svg>';
export const brand = '<span class="brand"><b class="monogram" aria-hidden="true">M</b><strong>MORE<span>PRICE</span></strong></span>';

