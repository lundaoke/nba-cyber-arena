// The Java bridge backgrounds the app only for the exact 'home' response.
// Do not use native WebView history: arena screens share a URL, and real
// game sessions have their own save/cancel paths.
export function androidBack(win,doc){
  const dialogs=[...doc.querySelectorAll('dialog[open]')];
  const dialog=dialogs.at(-1);
  if(dialog){dialog.close();return 'handled'}
  const path=win.location.pathname;
  if(typeof win.arenaPageBack!=='function')return 'handled';
  if(win.arenaPageBack())return 'handled';
  if(['/', '/index.html'].includes(path)){
    const home=doc.getElementById('home');
    return home&&!home.hidden?'home':'handled';
  }
  if(['/expedition.html','/story.html','/career.html'].includes(path)){
    win.location.replace('/');
  }
  return 'handled';
}
