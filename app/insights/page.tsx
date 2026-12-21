import { redirect } from "next/navigation";

/** 数据看板已合并进总览：保留旧路由并重定向，避免旧链接失效 */
export default function InsightsPage() {
  redirect("/");
}
