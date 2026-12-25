/**
 * 文章生成接口的输入上限（前后端共用）。
 * 目的：防止有人通过接口塞入超长提示词消耗大量输入 Token。
 */
export const ARTICLE_LIMITS = {
  /** 单次请求体上限（字节） */
  bodyBytes: 512 * 1024,
  /** 系统提示词最大字符数（约 2500–3000 token） */
  systemPromptChars: 4000,
  /** 主题 / 补充要求最大字符数 */
  topicChars: 2000,
  /** 单条素材说明（图片 / 视频 note）最大字符数 */
  mediaNoteChars: 200,
  /** 素材文件名最大字符数 */
  mediaNameChars: 200,
  /** 单次请求最多可选素材数量 */
  mediaCount: 50,
  /** 单次请求最多可选产品 / 题目 id 数量 */
  idCount: 200,
  /** 最终提示词（含知识库）总长度上限，防止输入 token 无上限膨胀 */
  promptTotalChars: 60000,
  /** 每个服务进程每小时最多生成次数 */
  perHour: 5,
  /** 两次生成的最小间隔（毫秒） */
  minIntervalMs: 5000,
} as const;
