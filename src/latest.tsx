import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";
import { EpisodeActions } from "./components/EpisodeActions";
import { EpisodeItem, withPodcastFile } from "./components/EpisodeItem";
import { useEnsureEpisodeInFile, useNewReleases, usePodcastFiles, useUpNext } from "./lib/hooks";
import { podcastFilesToLoad, useDebounced } from "./lib/prefetch";

export default function Command() {
  const releases = useNewReleases();
  const upNext = useUpNext();
  const [showDetail, setShowDetail] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const settledId = useDebounced(selectedId);

  const raw = releases.data ?? [];
  const queue = upNext.data ?? [];
  const queueIndex = new Map(queue.map((e, i) => [e.uuid, i]));
  const files = usePodcastFiles(
    raw.map((e) => e.podcastUuid),
    podcastFilesToLoad(raw, settledId),
  );
  useEnsureEpisodeInFile(raw.find((e) => e.uuid === settledId) ?? raw[0]);
  const toggle = () => setShowDetail((v) => !v);
  const refresh = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => releases.revalidate()} />;

  return (
    <List
      isLoading={releases.isLoading}
      isShowingDetail={showDetail && raw.length > 0}
      searchBarPlaceholder="Filter latest episodes"
      onSelectionChange={setSelectedId}
    >
      {raw.length === 0 && !releases.isLoading ? (
        <List.EmptyView
          icon={releases.error ? Icon.Warning : Icon.Microphone}
          title={releases.error ? "Couldn't load latest episodes" : "No Episodes"}
          description={releases.error?.message}
          actions={
            <ActionPanel>
              <Action
                title={releases.error ? "Retry" : "Refresh"}
                icon={Icon.ArrowClockwise}
                onAction={() => releases.revalidate()}
              />
            </ActionPanel>
          }
        />
      ) : (
        raw.map((r) => {
          const entry = files[r.podcastUuid];
          const e = withPodcastFile(r, entry?.data);
          const index = queueIndex.get(e.uuid) ?? -1;
          const notesLoading = !entry?.data && !entry?.error;
          return (
            <EpisodeItem
              key={e.uuid}
              episode={e}
              upNextIndex={index}
              upNextLength={queue.length}
              notesLoading={notesLoading}
              isShowingDetail={showDetail}
              showPodcast
              actions={
                <EpisodeActions
                  episode={e}
                  upNextIndex={index}
                  upNextLength={queue.length}
                  notesLoading={notesLoading}
                  context="latest"
                  onToggleDetail={toggle}
                >
                  {refresh}
                </EpisodeActions>
              }
            />
          );
        })
      )}
    </List>
  );
}
