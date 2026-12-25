/**
 * 接口通用防护（用于会调用大模型 / 消耗额度的路由）：
 * 1. 来源校验：Origin 与 Host 同源、Sec-Fetch-Site 放行同源（挡浏览器跨站触发）；
 * 2. 格式校验：要求 application/json（可按路由关闭，用于不带 body 的接口）；
 * 3. 体积校验：Content-Length 上限，防止超大请求体；
 * 4. 限流：进程内全局桶，支持「每小时次数 + 最小间隔 + 并发锁（同时只允许 1 个）」。
 *
 * 注意：限流状态存在内存里，服务重启会清零；适用于本机单人使用（默认监听 127.0.0.1）。
 * 若将来多人共用或暴露公网，需要改为按用户 / 令牌区分桶，并加登录鉴权。
 */
import { NextResponse } from "next/server";

export interface GuardReject {
  ok: false;
  status: number;
  error: string;
  retryAfterSec?: number;
}

export type GuardResult = { ok: true } | GuardReject;

/** 默认请求体上限（字节） */
export const DEFAULT_BODY_BYTES = 512 * 1024;

export interface RequestCheckOptions {
  /** 是否要求 Content-Type 为 application/json，默认 true */
  requireJson?: boolean;
  /** 请求体上限（字节） */
  maxBodyBytes?: number;
}

/** 校验请求头：Content-Type、Origin / Sec-Fetch-Site、Content-Length */
export function checkApiRequest(req: Request, opts: RequestCheckOptions = {}): GuardResult {
  const requireJson = opts.requireJson !== false;
  const maxBody = opts.maxBodyBytes ?? DEFAULT_BODY_BYTES;

  if (requireJson) {
    const ct = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (ct !== "application/json") {
      return { ok: false, status: 415, error: "请求格式不正确（需为 application/json）" };
    }
  }

  // 浏览器跨站请求一定带 Origin 或 Sec-Fetch-Site；命令行脚本可能两者都没有
  const origin = req.headers.get("origin");
  if (origin) {
    let originHost = "";
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      originHost = "";
    }
    const host = (req.headers.get("host") ?? "").toLowerCase();
    if (!originHost || !host || originHost !== host) {
      return { ok: false, status: 403, error: "请求来源不被允许（仅限在本系统页面内调用）" };
    }
  }
  const sfs = (req.headers.get("sec-fetch-site") ?? "").toLowerCase();
  if (sfs && sfs !== "same-origin" && sfs !== "same-site" && sfs !== "none") {
    return { ok: false, status: 403, error: "请求来源不被允许（仅限在本系统页面内调用）" };
  }

  const rawLen = req.headers.get("content-length");
  if (rawLen) {
    const len = Number(rawLen);
    if (Number.isFinite(len) && len > maxBody) {
      return { ok: false, status: 413, error: "请求内容过大，请减少输入后重试" };
    }
  }
  return { ok: true };
}

/**
 * 路由入口的便捷封装：校验通过返回 null，否则返回可直接 return 的 403/413/415 响应。
 * 用于所有会写库 / 改配置 / 删数据 / 调模型的 POST、PUT、PATCH、DELETE 路由，防跨站触发。
 */
export function guardRequest(req: Request, opts?: RequestCheckOptions): NextResponse | null {
  const r = checkApiRequest(req, opts);
  if (r.ok) return null;
  return NextResponse.json(
    { ok: false, error: "请求被拒绝：" + r.error.replace(/^请求/, "") },
    { status: r.status, headers: r.retryAfterSec ? { "Retry-After": String(r.retryAfterSec) } : undefined }
  );
}

export interface LimiterOptions {
  /** 任务名称，用于提示文案，如「文章生成」「采集」 */
  label: string;
  /** 每小时最多放行次数 */
  perHour: number;
  /** 两次放行的最小间隔（毫秒） */
  minIntervalMs: number;
}

export interface Limiter {
  /** 申请一次名额并占用并发锁；成功后必须调用 release() */
  acquire(now?: number): GuardResult;
  /** 释放并发锁 */
  release(): void;
  /** 清空限流状态（测试用） */
  reset(): void;
}

const BUCKET_KEY = "__geo_api_rate_buckets__";

interface Bucket {
  hits: number[];
  busy: boolean;
}

function bucketMap(): Record<string, Bucket> {
  const g = globalThis as unknown as Record<string, Record<string, Bucket> | undefined>;
  let m = g[BUCKET_KEY];
  if (!m) {
    m = {};
    g[BUCKET_KEY] = m;
  }
  return m;
}

/**
 * 创建一个进程内限流器（挂在 globalThis 上，路由模块重载也不丢状态）。
 * 成功 acquire 即记一次额度；被拒绝的请求（校验失败 / 并发占用 / 间隔不足）不占额度。
 */
export function createLimiter(name: string, opts: LimiterOptions): Limiter {
  const { label, perHour, minIntervalMs } = opts;

  function bucket(): Bucket {
    const m = bucketMap();
    let b = m[name];
    if (!b) {
      b = { hits: [], busy: false };
      m[name] = b;
    }
    return b;
  }

  return {
    acquire(now = Date.now()): GuardResult {
      const b = bucket();
      if (b.busy) {
        return { ok: false, status: 429, error: `已有${label}任务正在进行中，请等本次完成后再试`, retryAfterSec: 5 };
      }

      const hourAgo = now - 3600_000;
      b.hits = b.hits.filter((t) => t > hourAgo);

      const last = b.hits[b.hits.length - 1];
      if (last !== undefined && now - last < minIntervalMs) {
        const wait = Math.max(1, Math.ceil((minIntervalMs - (now - last)) / 1000));
        return {
          ok: false,
          status: 429,
          error: `操作过于频繁（${label}）：两次间隔不能少于 ${Math.ceil(minIntervalMs / 1000)} 秒，请 ${wait} 秒后再试`,
          retryAfterSec: wait,
        };
      }

      if (b.hits.length >= perHour) {
        const wait = Math.max(1, Math.ceil((b.hits[0] + 3600_000 - now) / 1000));
        const minutes = Math.max(1, Math.ceil(wait / 60));
        return {
          ok: false,
          status: 429,
          error: `${label}频率已达上限（每小时 ${perHour} 次），请在约 ${minutes} 分钟后重试`,
          retryAfterSec: wait,
        };
      }

      b.hits.push(now);
      b.busy = true;
      return { ok: true };
    },

    release(): void {
      bucket().busy = false;
    },

    reset(): void {
      const m = bucketMap();
      m[name] = { hits: [], busy: false };
    },
  };
}
