import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";
import { EpisodeActions } from "./components/EpisodeActions";
import { EpisodeItem, withPodcastFile } from "./components/EpisodeItem";
import { formatHoursMinutes, remainingSeconds } from "./lib/format";
import { useEnsureEpisodeInFile, usePodcastFiles, usePodcastList, useUpNext } from "./lib/hooks";
import { podcastFilesToLoad, useDebounced } from "./lib/prefetch";

export default function Command() {
  const upNext = useUpNext();
  const podcastList = usePodcastList();
  const [showDetail, setShowDetail] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const settledId = useDebounced(selectedId);

  const raw = upNext.data ?? [];
  const titles = new Map((podcastList.data ?? []).map((p) => [p.uuid, p.title]));
  const files = usePodcastFiles(
    raw.map((e) => e.podcastUuid),
    podcastFilesToLoad(raw, settledId),
  );
  useEnsureEpisodeInFile(raw.find((e) => e.uuid === settledId) ?? raw[0]);

  const episodes = raw.map((r) => withPodcastFile(r, files[r.podcastUuid]?.data, titles.get(r.podcastUuid)));
  const remaining = episodes.reduce((sum, e) => sum + remainingSeconds(e), 0);
  const sectionTitle = `${episodes.length} episode${episodes.length === 1 ? "" : "s"} · ${formatHoursMinutes(remaining)} remaining`;
  const toggle = () => setShowDetail((v) => !v);
  const refresh = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => upNext.revalidate()} />;

  return (
    <List
      isLoading={upNext.isLoading}
      isShowingDetail={showDetail && episodes.length > 0}
      searchBarPlaceholder="Filter Up Next"
      onSelectionChange={setSelectedId}
    >
      {episodes.length === 0 && !upNext.isLoading ? (
        <List.EmptyView
          icon={upNext.error ? Icon.Warning : Icon.Tray}
          title={upNext.error ? "Couldn't load Up Next" : "Up Next is empty"}
          description={upNext.error?.message}
          actions={
            <ActionPanel>
              <Action
                title={upNext.error ? "Retry" : "Refresh"}
                icon={Icon.ArrowClockwise}
                onAction={() => upNext.revalidate()}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={sectionTitle}>
          {episodes.map((e, index) => {
            const entry = files[e.podcastUuid];
            const notesLoading = !entry?.data && !entry?.error;
            return (
              <EpisodeItem
                key={e.uuid}
                episode={e}
                upNextIndex={index}
                upNextLength={episodes.length}
                notesLoading={notesLoading}
                isShowingDetail={showDetail}
                showPodcast
                inUpNextView
                actions={
                  <EpisodeActions
                    episode={e}
                    upNextIndex={index}
                    upNextLength={episodes.length}
                    notesLoading={notesLoading}
                    context="upNext"
                    onToggleDetail={toggle}
                  >
                    {refresh}
                  </EpisodeActions>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
