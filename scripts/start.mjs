#!/usr/bin/env node
/**
 * 一键启动脚本：npm run up
 *
 * 自动完成：Node 版本检查 → 安装依赖 → 首次/变更后构建 → 选可用端口 → 启动服务 → 打开浏览器。
 * 环境变量：
 *   PORT         起始端口（默认 3110；被占用时自动顺延到下一个可用端口）
 *   HOST         监听地址（默认 127.0.0.1，仅本机可访问；设为 0.0.0.0 会暴露到局域网）
 *   NO_OPEN      设为 1 时不自动打开浏览器
 *   SKIP_BUILD   设为 1 时跳过构建检查
 */
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IS_WIN = process.platform === "win32";
const HOST = process.env.HOST || "127.0.0.1";
const START_PORT = Number(process.env.PORT) || 3110;
const OPEN_BROWSER = process.env.NO_OPEN !== "1";
const SKIP_BUILD = process.env.SKIP_BUILD === "1";
const NEXT_BIN = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
/** 生产构建专用目录：与开发模式的 .next 隔离，避免和正在运行的 npm run dev 互相覆盖 */
const DIST_DIR_NAME = ".next-build";
const BUILD_ID = path.join(ROOT, DIST_DIR_NAME, "BUILD_ID");
/** next build / next start 都读取这个环境变量 */
const NEXT_ENV = { ...process.env, NEXT_DIST_DIR: DIST_DIR_NAME };

function log(msg) {
  console.log(`[geo-monitor] ${msg}`);
}

function fail(msg) {
  console.error(`[geo-monitor] ${msg}`);
  process.exit(1);
}

function runNpm(args) {
  const r = spawnSync("npm", args, { cwd: ROOT, stdio: "inherit", shell: IS_WIN });
  if (r.error) fail(`执行 npm ${args.join(" ")} 失败：${r.error.message}`);
  if (r.status !== 0) process.exit(r.status ?? 1);
}

/* 1. Node 版本 */
const nodeMajor = Number(process.versions.node.split(".")[0]);
if (nodeMajor < 20) {
  fail(`需要 Node.js 20 或更高版本，当前为 v${process.versions.node}。请先升级 Node.js 后重试。`);
}

/* 2. 依赖 */
if (!existsSync(NEXT_BIN)) {
  log("未检测到依赖，正在安装（npm ci）…");
  runNpm(existsSync(path.join(ROOT, "package-lock.json")) ? ["ci"] : ["install"]);
}

/* 3. .env（没有则从示例复制一份） */
const ENV_FILE = path.join(ROOT, ".env");
const ENV_EXAMPLE = path.join(ROOT, ".env.example");
if (!existsSync(ENV_FILE) && existsSync(ENV_EXAMPLE)) {
  copyFileSync(ENV_EXAMPLE, ENV_FILE);
  log("已生成 .env（来自 .env.example），需要时可在其中填写模型平台 API Key。");
}

/* 4. 构建（首次或源码比构建产物新时） */
function newestMtime(target) {
  let latest = 0;
  const stack = [target];
  while (stack.length) {
    const p = stack.pop();
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      for (const name of readdirSync(p)) stack.push(path.join(p, name));
    } else if (st.mtimeMs > latest) {
      latest = st.mtimeMs;
    }
  }
  return latest;
}

if (!SKIP_BUILD) {
  const sourcePaths = [
    "app",
    "lib",
    "components",
    "public",
    "package.json",
    "next.config.mjs",
    "tailwind.config.ts",
    "postcss.config.mjs",
    "tsconfig.json",
  ].map((p) => path.join(ROOT, p));

  const buildTime = existsSync(BUILD_ID) ? statSync(BUILD_ID).mtimeMs : 0;
  const sourceTime = Math.max(...sourcePaths.map((p) => newestMtime(p)));
  const needBuild = !existsSync(BUILD_ID) || sourceTime > buildTime;

  if (needBuild) {
    log(existsSync(BUILD_ID) ? "检测到代码有更新，正在重新构建…" : "首次启动，正在构建（约 30–90 秒）…");
    const r = spawnSync(process.execPath, [NEXT_BIN, "build"], {
      cwd: ROOT,
      stdio: "inherit",
      env: { ...NEXT_ENV, NEXT_TELEMETRY_DISABLED: "1" },
    });
    if (r.error) fail(`构建失败：${r.error.message}`);
    if (r.status !== 0) fail("构建失败，请查看上方报错信息。");
  }
}

/* 5. 选一个可用端口 */
/** 端口是否已有进程在监听（同时查 IPv4 / IPv6：避免 *:3110 被 IPv6 占用时 IPv4 绑定仍"成功"导致同端口双实例） */
function canConnect(host, port) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    const done = (v) => {
      sock.destroy();
      resolve(v);
    };
    sock.setTimeout(400);
    sock.once("connect", () => done(true));
    sock.once("timeout", () => done(false));
    sock.once("error", () => done(false));
  });
}

async function isPortFree(port) {
  if (await canConnect("127.0.0.1", port)) return false;
  if (HOST === "127.0.0.1" && (await canConnect("::1", port))) return false;
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, HOST);
  });
}

async function pickPort() {
  for (let port = START_PORT; port < START_PORT + 30; port++) {
    if (await isPortFree(port)) return port;
  }
  fail(`端口 ${START_PORT}–${START_PORT + 29} 都被占用，请用 PORT=xxxx 指定其他端口。`);
}

/* 6. 启动服务 */
function openBrowser(url) {
  try {
    if (IS_WIN) {
      spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {
    /* 打不开浏览器不影响服务 */
  }
}

function waitForReady(url, child) {
  return new Promise((resolve) => {
    let exited = false;
    let lastStatus = 0;
    child.once("exit", () => {
      exited = true;
    });
    const probeUrl = `${url.replace(/\/\/[^/:]+/, "//127.0.0.1")}/api/state`;
    const deadline = Date.now() + 90_000;
    const tick = async () => {
      if (exited) return resolve({ ok: false, reason: "exited" });
      if (Date.now() > deadline) return resolve({ ok: false, reason: "timeout", status: lastStatus });
      try {
        const res = await fetch(probeUrl, { signal: AbortSignal.timeout(3000) });
        lastStatus = res.status;
        if (res.ok) return resolve({ ok: true, status: res.status });
      } catch {
        /* 还没起来，继续试 */
      }
      setTimeout(tick, 500);
    };
    tick();
  });
}

async function main() {
  mkdirSync(path.join(ROOT, ".data", "uploads"), { recursive: true });
  const port = await pickPort();
  const url = `http://${HOST === "0.0.0.0" ? "127.0.0.1" : HOST}:${port}`;

  log(`正在启动服务：${url}`);
  const child = spawn(process.execPath, [NEXT_BIN, "start", "-H", HOST, "-p", String(port)], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...NEXT_ENV, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" },
  });

  const stop = () => {
    if (!child.killed) child.kill("SIGTERM");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  child.on("exit", (code) => process.exit(code ?? 0));

  const ready = await waitForReady(url, child);
  if (ready.ok) {
    log(`服务已就绪：${url}`);
    if (OPEN_BROWSER && (HOST === "127.0.0.1" || HOST === "localhost")) {
      log("正在打开浏览器…（按 Ctrl+C 停止服务）");
      openBrowser(url);
    } else {
      log("按 Ctrl+C 停止服务。");
    }
  } else if (ready.reason !== "exited") {
    const statusTip = ready.status ? `（健康检查接口最后返回 HTTP ${ready.status}）` : "";
    if (!child.killed) child.kill("SIGTERM");
    fail(
      `服务在 90 秒内没有就绪${statusTip}。请查看上方日志；可尝试删除 ${DIST_DIR_NAME} 目录后重新双击启动。`
    );
  }
}

main().catch((err) => {
  fail(err?.stack || String(err));
});
