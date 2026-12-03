/**
 * GitHub Pages 发布构建：在打包前探测保护服务是否可用，结果写入 VITE_VALUEJS_PACK_SERVICE_OK。
 * 线上 Demo 不再在浏览器里请求 /api/valuejs/status。
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

async function probePackService(origin, { retries = 4 } = {}) {
  const base = String(origin || "").replace(/\/$/, "");
  if (!base) {
    console.warn("[build] 未设置 VITE_VALUEJS_API_ORIGIN，跳过探活（视为本地构建）");
    return true;
  }
  const url = `${base}/api/valuejs/status`;
  let lastMsg = "";
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(12000),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data && data.ok !== false && data.hasWasm === true) {
        console.log("[build] 保护服务探活成功:", url);
        return true;
      }
      if (isFcGatewayPayload(data)) {
        lastMsg = `${data.Code}: ${data.Message || res.status}`;
      } else {
        lastMsg = data.error || `HTTP ${res.status}`;
      }
    } catch (e) {
      lastMsg = e && e.message ? e.message : String(e);
    }
    if (attempt < retries - 1) {
      await sleep(400 * (attempt + 1));
    }
  }
  console.error("[build] 保护服务探活失败:", lastMsg || url);
  return false;
}

async function main() {
  const skip =
    process.env.SKIP_PACK_SERVICE_PROBE === "1" ||
    process.env.SKIP_PACK_SERVICE_PROBE === "true";
  const origin = process.env.VITE_VALUEJS_API_ORIGIN || "";
  let packOk = true;
  if (!skip) {
    packOk = await probePackService(origin);
  } else {
    console.warn("[build] SKIP_PACK_SERVICE_PROBE 已开启，不探活，默认服务可用");
  }

  const env = {
    ...process.env,
    VITE_VALUEJS_PACK_SERVICE_OK: packOk ? "true" : "false",
  };

  const vite = spawnSync(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["vite", "build"],
    { cwd: root, env, stdio: "inherit" },
  );
  process.exit(vite.status === 0 ? 0 : vite.status || 1);
}

main();