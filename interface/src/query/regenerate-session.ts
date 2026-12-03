import { authAdapter, Fault, UserSession } from 'epicenter-libs';
import { store } from '~/store';
import { ADMIN_LOGIN_ERROR, awaitingLogoutAtom, readSessionSync, sessionAtom } from './auth';

export const matchAttemptRegenerate = (() => {
  const status = 401;
  const codes = ['AUTHENTICATION_EXPIRED', 'AUTHENTICATION_INVALIDATED'];
  return (error: Fault) =>
    Boolean(error.status === status && error.code && codes.includes(error.code));
})();

let regeneration: { session: UserSession; promise: Promise<void> } | undefined;
export const regenerateSession = () => {
  const session = readSessionSync();
  if (!session?.groupKey) return Promise.reject();
  if (regeneration?.session === session) return regeneration.promise;

  const promise = authAdapter
    .regenerate(session.groupKey, { inert: true })
    .then((regenerated) => {
      if (readSessionSync() !== session) throw new Error('Session changed during regeneration');
      if (regenerated.objectType === 'admin') throw new Error(ADMIN_LOGIN_ERROR);
      store.set(sessionAtom, regenerated);
    })
    .catch((error) => {
      if (readSessionSync() === session) {
        console.error(error);
        store.set(awaitingLogoutAtom, true);
      }
      throw error;
    })
    .finally(() => {
      if (regeneration?.promise === promise) regeneration = undefined;
    });
  regeneration = { session, promise };
  return promise;
};

export const matchUnrecoverableSession = (error: Fault) =>
  error.message === 'UNRECOVERABLE_SESSION';
