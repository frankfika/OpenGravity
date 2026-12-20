// 话题作品阅读 → 课程工坊的私人问题一次性交接。
// 只保存在模块内存中并绑定接收账号 id，take 读取一次即清除；
// peek 只读不清除，供渲染期安全读取（React StrictMode 会双调用初始化器）。
// 不写入 URL、浏览器历史、日志或任何持久存储，切换账号后不可读取。
export interface StagedTopicQuestion {
  userId: string;
  question: string;
  topicKey: string;
  topicName: string;
}

let pending: StagedTopicQuestion | null = null;

export function stageTopicQuestion(entry: StagedTopicQuestion): void {
  pending = entry;
}

export function peekTopicQuestion(userId: string | null | undefined): StagedTopicQuestion | null {
  if (!pending || !userId || pending.userId !== userId) return null;
  return pending;
}

export function takeTopicQuestion(userId: string | null | undefined): StagedTopicQuestion | null {
  if (!pending || !userId || pending.userId !== userId) return null;
  const entry = pending;
  pending = null;
  return entry;
}
