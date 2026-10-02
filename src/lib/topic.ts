/** Keep in sync with the backfill in prisma/migrations/20261002120000_oauth_accounts_topic_key. */
export function normalizeTopic(topic: string) {
  return topic.trim().replace(/\s+/g, " ").replace(/[\s.?!,;:]+$/, "").toLowerCase();
}

export function cleanTopic(topic: string) {
  const cleaned = topic.trim().replace(/\s+/g, " ").replace(/[\s.?!,;:]+$/, "");
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}
