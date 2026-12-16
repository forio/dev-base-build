import { useSuspenseQuery } from '@tanstack/react-query';
import type { UserSession } from 'epicenter-libs';
import { Lang } from '~/components/lang';
import { Button } from '~/components/ui/button/button';
import { Card } from '~/components/ui/card/card';
import { useGuardedSession } from '~/query/auth';
import { EpisodeQuery } from '~/query/episode';
import { RunQuery } from '~/query/run';

export const PlayerHome = () => {
  const session = useGuardedSession();

  const { data: episode, isFetching, isError, refetch } = useSuspenseQuery(
    EpisodeQuery.current({ session })
  );

  if (!episode) {
    return (
      <Card>
        <p role="status">
          <Lang ns="play">{isError ? 'episode_check_failed' : 'waiting_for_episode'}</Lang>
        </p>
        <Button disabled={isFetching} onClick={() => void refetch()}>
          <Lang>try_again</Lang>
        </Button>
      </Card>
    );
  }

  return <PlayerRun session={session} episodeKey={episode.episodeKey} />;
};

const PlayerRun = ({ session, episodeKey }: { session: UserSession; episodeKey: string }) => {
  const { data: run } = useSuspenseQuery(
    RunQuery.byUserPerEpisode({ session, episodeKey })
  );
  const { data: _variables } = useSuspenseQuery(
    RunQuery.variables({
      runKey: run.runKey,
    })
  );

  return null;
};
