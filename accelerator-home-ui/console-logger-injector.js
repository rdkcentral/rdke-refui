/**
 * Console Logger Injector
 * Redirect console logs to remote server only
 * Configuration: Edit SERVER_IP and SERVER_PORT below
 */

(function() {
  const SERVER_IP = '10.0.0.35';
  const SERVER_PORT = 9000;
  const serverUrl = `http://${SERVER_IP}:${SERVER_PORT}/sessionlog`;

  function formatMessage(args) {
    return args
      .filter(arg => typeof arg !== 'string' || (!arg.startsWith('%c') && !arg.includes('background-color:')))
      .map(arg => {
        if (typeof arg === 'object') {
          try {
            return JSON.stringify(arg);
          } catch {
            return String(arg);
          }
        }
        return String(arg);
      })
      .join(' ');
  }

  function send(level, message) {
    if (!message) return;
    fetch(serverUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level, message, timestamp: new Date().toISOString() })
    }).catch(() => {});
  }

  console.log = (...args) => send('LOG', formatMessage(args));
  console.error = (...args) => send('ERROR', formatMessage(args));
  console.warn = (...args) => send('WARN', formatMessage(args));
  console.info = (...args) => send('INFO', formatMessage(args));
  console.debug = (...args) => send('DEBUG', formatMessage(args));
})();
