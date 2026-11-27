const query = new URLSearchParams(window.location.search);

if (query.has('round') || query.get('view') === 'terminal') {
  document.title = 'RangeBond Terminal · Unichain Sepolia';
  await import('./main.jsx');
} else if (query.get('view') === 'docs') {
  document.title = 'RangeBond Docs · Architecture and trial guide';
  await import('./docs.jsx');
} else {
  await import('./home.jsx');
}
