// TEMPORARY: diagnostics for the dev-only failures of cmsLayerCreator and
// layerCreatorValidation. Remove with the commit that adds it.
import { Page, TestInfo } from "@playwright/test";

const log = (...args: unknown[]) => console.log("[diag]", ...args);

export function attachDiagnostics(page: Page, label: string) {
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type()))
      log(label, "console." + m.type(), m.text().slice(0, 300));
  });
  page.on("pageerror", (e) => log(label, "pageerror", String(e).slice(0, 300)));
  page.on("requestfailed", (r) =>
    log(label, "requestfailed", r.method(), r.url().slice(0, 200), r.failure()?.errorText)
  );
  page.on("response", (r) => {
    const url = r.url();
    if (url.includes("e2e-mock.reearth.test") || (url.includes("/graphql") && !r.ok()))
      log(label, "response", r.status(), r.request().method(), url.slice(0, 200));
  });
}

// Runs in the page after a failed test.
export async function probeAfterFailure(page: Page, testInfo: TestInfo, urls: string[]) {
  if (testInfo.status === testInfo.expectedStatus) return;
  log("FAILED:", testInfo.title, "retry", testInfo.retry);
  const info = await page
    .evaluate(async (targets) => {
      const out: Record<string, unknown> = {
        href: location.href,
        ua: navigator.userAgent,
        abortSignalAny: typeof (AbortSignal as unknown as { any?: unknown }).any,
        abortSignalTimeout: typeof AbortSignal.timeout
      };
      const cfg = await fetch("/reearth_config.json").then((r) => r.json()).catch((e) => String(e));
      out.config = cfg && typeof cfg === "object"
        ? { cmsUrl: cfg.cmsUrl, featureCollection: cfg.featureCollection, cloudApi: cfg.cloudApi, api: cfg.api }
        : cfg;
      out.probes = [];
      for (const url of targets) {
        try {
          const res = await fetch(url, {
            signal: AbortSignal.any([new AbortController().signal, AbortSignal.timeout(15000)])
          });
          const reader = res.body?.getReader();
          const first = reader ? await reader.read() : undefined;
          (out.probes as unknown[]).push({ url, status: res.status, type: res.type, ct: res.headers.get("content-type"), bytes: first?.value?.length });
        } catch (e) {
          (out.probes as unknown[]).push({ url, error: `${(e as Error).name}: ${(e as Error).message}` });
        }
      }
      out.alerts = [...document.querySelectorAll("[role=alert]")].map((e) => (e.textContent || "").slice(0, 200));
      out.cards = [...document.querySelectorAll("[data-testid^='asset-layer-creator-card-']")].map((e) => e.getAttribute("data-testid"));
      out.dialogText = (document.querySelector("[role=dialog]")?.textContent || "").slice(0, 400);
      return out;
    }, urls)
    .catch((e) => ({ evaluateError: String(e) }));
  log("probe", JSON.stringify(info));
}
