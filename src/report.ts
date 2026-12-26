// Tells our own web server whether the app works in the old Tesla browser (MCU1), which we
// cannot test ourselves. Each result is a request for report.txt, read later in the server's
// logs. Only results and the window size are sent, never a position.

/** The reported MCU1 browser, or ?report=1 to try this anywhere. */
export function reportWanted(userAgent: string, query: Record<string, string>): boolean {
  return /QtCarBrowser/.test(userAgent) || query.report === '1';
}

/** Sends each different result once, and nothing more about a subject once it has worked. */
export function createReporter(wanted: boolean, send: (query: string) => void) {
  const sent: Record<string, boolean> = {};
  const worked: Record<string, boolean> = {};
  return (subject: 'app' | 'gps' | 'wind', result: string): void => {
    const query = subject + '=' + result;
    if (!wanted || sent[query] || worked[subject]) return;
    sent[query] = true;
    if (/^ok/.test(result)) worked[subject] = true;
    send(query);
  };
}

export function sendReport(query: string): void {
  try {
    const request = new XMLHttpRequest();
    request.open('GET', './report.txt?' + query + '&t=' + Date.now(), true);
    request.send();
  } catch {
    // The app matters more than the report.
  }
}
