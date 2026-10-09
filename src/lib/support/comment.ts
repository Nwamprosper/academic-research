/** Kinds of private comment from the Help Centre (saved as "feedback" tickets). */
export const COMMENT_KINDS = ["difficulty", "bug", "suggestion"] as const;
export type CommentKind = (typeof COMMENT_KINDS)[number];

export const COMMENT_MAX = 2000;
export const COMMENT_MIN = 5;

export function isCommentKind(value: string): value is CommentKind {
  return (COMMENT_KINDS as readonly string[]).includes(value);
}
