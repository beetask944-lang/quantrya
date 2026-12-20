type QuantyraErrorOptions = {
  mechanism?: "manual" | "onerror" | "unhandledrejection" | "react_error_boundary";
  handled?: boolean;
  severity?: "error" | "warning" | "info";
};

type QuantyraEvents = {
  captureException?: (
    error: unknown,
    context?: Record<string, unknown>,
    options?: QuantyraErrorOptions,
  ) => void;
};

declare global {
  interface Window {
    __quantyraEvents?: QuantyraEvents;
  }
}

export function reportQuantyraError(error: unknown, context: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return;
  window.__quantyraEvents?.captureException?.(
    error,
    {
      source: "react_error_boundary",
      route: window.location.pathname,
      ...context,
    },
    {
      mechanism: "react_error_boundary",
      handled: false,
      severity: "error",
    },
  );
}
