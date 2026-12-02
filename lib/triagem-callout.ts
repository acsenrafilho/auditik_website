/** Topics that get the hearWHO screening callout on a blog post. */
export const TRIAGEM_CALLOUT_TOPICS = [
  "perda-auditiva",
  "diagnostico-avaliacao",
] as const;

export function shouldShowTriagemCallout(topics: readonly string[]): boolean {
  return topics.some((topic) =>
    (TRIAGEM_CALLOUT_TOPICS as readonly string[]).includes(topic),
  );
}
