/** 打包、状态、自检都打到后端，页面本身不打包。 */
export function apiOrigin() {
  return String(import.meta.env.VITE_VALUEJS_API_ORIGIN || "").replace(/\/$/, "");
}

function apiUrl(path) {
  const origin = apiOrigin();
  if (!origin) {
    throw new Error("未配置后端地址 VITE_VALUEJS_API_ORIGIN");
  }
  return `${origin}${path}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 阿里云 FC / API 网关偶发 JSON（如 ExternalRedirectForbidden），与 ValueJsServer 业务 JSON 区分 */
function isFcGatewayPayload(data) {
  return Boolean(
    data &&
      typeof data === "object" &&
      typeof data.Code === "string" &&
      typeof data.RequestId === "string" &&
      data.success === undefined &&
      data.ok === undefined,
  );
}

function gatewayErrorMessage(data, status) {
  const code = String(data.Code || "gateway_error");
  const msg = String(data.Message || "").trim();
  if (code === "ExternalRedirectForbidden") {
    return "保护服务网关拒绝外部重定向（多为瞬时故障，请稍后重试）";
  }
  return msg ? `${code}: ${msg}` : `保护服务网关错误 (${status || code})`;
}

function isTransientGatewayError(data) {
  if (!isFcGatewayPayload(data)) return false;
  const code = String(data.Code || "");
  return (
    code === "ExternalRedirectForbidden" ||
    code === "InternalError" ||
    code === "ServiceUnavailable" ||
    code === "Throttling.User"
  );
}

export function recordDemoVisit() {
  const origin = apiOrigin();
  if (!origin || typeof fetch !== "function") return;
  fetch(apiUrl("/api/valuejs/visit"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ demo: "github" }),
    keepalive: true,
  }).catch(() => { });
}

export async function submitDemoIntent(payload) {
  const res = await fetch(apiUrl("/api/valuejs/intent"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `提交失败 (${res.status})`);
  }
  return data;
}

export async function fetchCoreStatus({ retries = 3 } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(apiUrl("/api/valuejs/status"), {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (isFcGatewayPayload(data)) {
          const err = new Error(gatewayErrorMessage(data, res.status));
          err.gateway = true;
          err.transient = isTransientGatewayError(data);
          throw err;
        }
        throw new Error(data.error || `status ${res.status}`);
      }
      if (data.ok === false) {
        throw new Error(data.error || "status unavailable");
      }
      return data;
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
      const transient = lastErr.transient !== false;
      if (attempt < retries - 1 && transient) {
        await sleep(350 * (attempt + 1));
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr || new Error("status unavailable");
}

const PACK_TIMEOUT_MS = 180000;

export async function packSource(payload) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PACK_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(apiUrl("/api/valuejs/pack"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
  } catch (e) {
    const err =
      e && (e.name === "AbortError" || ctrl.signal.aborted)
        ? new Error("打包超时。请确认阿里云上的 ValueJsServer 仍在响应")
        : e instanceof Error
          ? e
          : new Error(String(e));
    err.serviceDown = true;
    throw err;
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    const gateway = isFcGatewayPayload(data);
    const err = new Error(
      gateway
        ? gatewayErrorMessage(data, res.status)
        : data.error || `打包失败 (${res.status})`,
    );
    err.code = data.code || (gateway ? data.Code : "") || "";
    err.status = res.status;
    const fromApp =
      data.success === false ||
      typeof data.error === "string" ||
      Boolean(err.code && !gateway);
    err.serviceDown =
      gateway || !fromApp || res.status >= 502 || isTransientGatewayError(data);
    throw err;
  }
  return data.result;
}

export async function runPackSelfCheck(payload) {
  const res = await fetch(apiUrl("/api/valuejs/selfcheck"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (data.result) return data.result;
  throw new Error(data.error || `自检失败 (${res.status})`);
}

export function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: "application/javascript;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename || "protected.js";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function formatBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`;
  return `${(v / 1024 / 1024).toFixed(2)} MB`;
}

/** 唯一打包路径：标准保护、公开运行。输出格式只跟原文走，页面上不选。 */
export function buildFixedPackPayload({ sourceName, sourceContent }) {
  const cjs = /\bmodule\.exports\b|\bexports\.[A-Za-z_$]/.test(sourceContent);
  const globalHit = sourceContent.match(/window\.([A-Za-z_$][\w$]*)\s*=/);
  return {
    sourceContent,
    sourceName,
    downloadFileName: sourceName || "input.js",
    packMode: "balanced",
    effectProtectPriority: "perf",
    sizeMode: "standard",
    compressBusinessPayload: false,
    effectForceLoopIr: false,
    removeComments: true,
    enableTimeLimit: false,
    enablePrivate: false,
    outputFormat: cjs ? "cjs" : "umd",
    umdGlobalName: globalHit ? globalHit[1] : "Lib",
  };
}
