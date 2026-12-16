import type { Session, UserSession } from 'epicenter-libs';

export function projectSession(
  session: Session | undefined,
  {
    accountShortName,
    projectShortName,
  }: { accountShortName: string; projectShortName: string }
): UserSession | undefined {
  if (session?.objectType !== 'user' || session.accountShortName !== accountShortName) {
    return undefined;
  }

  const hasProjectScope =
    session.projectShortName !== undefined || Boolean(session.groupKey);
  if (hasProjectScope && session.projectShortName !== projectShortName) {
    return undefined;
  }

  return session;
}
