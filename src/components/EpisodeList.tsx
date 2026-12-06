import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";
import { usePodcastFile, useUpNext } from "../lib/hooks";
import { EpisodeActions } from "./EpisodeActions";
import { EpisodeItem } from "./EpisodeItem";

/** All episodes of one podcast (pushed view). */
export function EpisodeList({ podcastUuid, title }: { podcastUuid: string; title?: string }) {
  const file = usePodcastFile(podcastUuid);
  const upNext = useUpNext();
  const [showDetail, setShowDetail] = useState(true);

  const queue = upNext.data ?? [];
  const queueIndex = new Map(queue.map((e, i) => [e.uuid, i]));
  const podcastTitle = file.data?.podcast.title || title || "";
  const episodes = [...(file.data?.episodes ?? [])].sort((a, b) => b.published.localeCompare(a.published));
  const toggle = () => setShowDetail((v) => !v);
  const refresh = (
    <Action title="Refresh Podcast" icon={Icon.ArrowClockwise} onAction={() => file.revalidate()} />
  );

  return (
    <List
      navigationTitle={podcastTitle || "Episodes"}
      isLoading={file.isLoading}
      isShowingDetail={showDetail && episodes.length > 0}
      searchBarPlaceholder={`Filter episodes${podcastTitle ? ` of ${podcastTitle}` : ""}`}
    >
      {episodes.length === 0 && !file.isLoading ? (
        <List.EmptyView
          icon={file.error ? Icon.Warning : Icon.Microphone}
          title={file.error ? "Couldn't load episodes" : "No Episodes"}
          description={file.error?.message}
          actions={
            <ActionPanel>
              <Action
                title={file.error ? "Retry" : "Refresh"}
                icon={Icon.ArrowClockwise}
                onAction={() => file.revalidate()}
              />
            </ActionPanel>
          }
        />
      ) : (
        episodes.map((raw) => {
          const e = { ...raw, podcastTitle: raw.podcastTitle || podcastTitle };
          const index = queueIndex.get(e.uuid) ?? -1;
          return (
            <EpisodeItem
              key={e.uuid}
              episode={e}
              upNextIndex={index}
              upNextLength={queue.length}
              isShowingDetail={showDetail}
              actions={
                <EpisodeActions
                  episode={e}
                  upNextIndex={index}
                  upNextLength={queue.length}
                  context="episodes"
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

