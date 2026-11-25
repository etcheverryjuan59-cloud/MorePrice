const DEFAULT_THRESHOLD = 5;
let threshold = DEFAULT_THRESHOLD;
let refreshing;

export function getStockAlertThreshold() {
  return threshold;
}

async function loadThreshold() {
  try {
    const response = await fetch(new URL("./firebase-client.json", import.meta.url), {
      signal: AbortSignal.timeout(3000)
    });
    if (!response.ok) return threshold;
    const config = await response.json();
    if (!config.projectId || !config.appId || !config.apiKey) return threshold;

    const [{ initializeApp, getApps }, rc] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/11.10.0/firebase-remote-config.js")
    ]);
    if (!(await rc.isSupported())) return threshold;
    const name = "more-price-alerts";
    const app = getApps().find(existing => existing.name === name) || initializeApp(config, name);
    const remote = rc.getRemoteConfig(app);
    remote.settings.minimumFetchIntervalMillis = 60 * 60 * 1000;
    remote.settings.fetchTimeoutMillis = 3000;
    remote.defaultConfig = { stock_alert_threshold: DEFAULT_THRESHOLD };
    await rc.ensureInitialized(remote);
    const apply = () => {
      const value = rc.getString(remote, "stock_alert_threshold");
      if (/^\d{1,5}$/.test(value)) threshold = Number(value);
    };
    apply();
    await rc.fetchAndActivate(remote);
    apply();
  } catch {
    // El aviso sigue disponible con el último umbral válido durante una interrupción.
  }
  return threshold;
}

export function refreshStockAlertThreshold() {
  refreshing ??= loadThreshold().finally(() => { refreshing = undefined; });
  return refreshing;
}
