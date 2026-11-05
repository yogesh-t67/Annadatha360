/**
 * Features that are built as screens but not connected to a live service yet. While false, the app hides
 * every way in, so farmers never meet a button that does nothing. Flip to true once the backend is live.
 */
export const LIVE_FEATURES = {
  /** Pest/weather/price alerts (AlertsScreen): needs the alerts feed. */
  alerts: false,
  /** "Request callback" from an expert (ExpertHelpScreen): needs the callback desk. */
  expertCallback: false,
  /** Settings → Notifications: needs push notifications; nothing reads the setting yet. */
  notifications: false,
} as const;
