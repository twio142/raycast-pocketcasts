import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { Podcast, pocketCastsUrl } from "./api/endpoints";
import { EpisodeList } from "./components/EpisodeList";
import { PodcastItem } from "./components/PodcastItem";
import { formatDate, formatRelativeDate } from "./lib/format";
import { getEntry, refreshPodcastFile, usePodcastFiles, usePodcastList } from "./lib/hooks";
import { unsubscribe } from "./lib/mutations";
import { CacheKey } from "./lib/storage";

async function refreshPodcast(p: Podcast) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Refreshing podcast…", message: p.title });
  await refreshPodcastFile(p.uuid);
  if (!getEntry(CacheKey.podcastFile(p.uuid)).error) {
    toast.style = Toast.Style.Success;
    toast.title = "Refreshed";
  }
}

export default function Command() {
  const list = usePodcastList();
  const [showDetail, setShowDetail] = useState(true);

  // Fallback if the list endpoint stops returning these fields (RESEARCH §3.4).
  const incomplete = (list.data ?? []).filter((p) => !p.title || !p.author || !p.lastEpisodePublished).map((p) => p.uuid);
  const files = usePodcastFiles(incomplete, incomplete);

  const podcasts = (list.data ?? [])
    .map((p): Podcast => {
      const f = files[p.uuid]?.data?.podcast;
      if (!f) return p;
      return {
        ...p,
        title: p.title || f.title,
        author: p.author || f.author,
        lastEpisodePublished: p.lastEpisodePublished || f.lastEpisodePublished,
        descriptionHtml: p.descriptionHtml || f.descriptionHtml,
      };
    })
    .sort((a, b) => (b.lastEpisodePublished ?? "").localeCompare(a.lastEpisodePublished ?? ""));

  const refreshAll = <Action title="Refresh All" icon={Icon.ArrowClockwise} onAction={() => list.revalidate()} />;

  return (
    <List
      isLoading={list.isLoading}
      isShowingDetail={showDetail && podcasts.length > 0}
      searchBarPlaceholder="Filter podcasts"
    >
      {podcasts.length === 0 && !list.isLoading ? (
        <List.EmptyView
          icon={list.error ? Icon.Warning : Icon.Microphone}
          title={list.error ? "Couldn't load podcasts" : "No Podcasts"}
          description={list.error?.message}
          actions={
            <ActionPanel>
              <Action
                title={list.error ? "Retry" : "Refresh"}
                icon={Icon.ArrowClockwise}
                onAction={() => list.revalidate()}
              />
            </ActionPanel>
          }
        />
      ) : (
        podcasts.map((p) => (
          <PodcastItem
            key={p.uuid}
            podcast={p}
            isShowingDetail={showDetail}
            accessories={[
              { text: formatRelativeDate(p.lastEpisodePublished), tooltip: formatDate(p.lastEpisodePublished) },
            ]}
            actions={
              <ActionPanel title={p.title}>
                <ActionPanel.Section>
                  <Action.Push
                    title="Show Episodes"
                    icon={Icon.List}
                    target={<EpisodeList podcastUuid={p.uuid} title={p.title} />}
                  />
                  {p.link && <Action.OpenInBrowser title="Open Homepage" url={p.link} />}
                  <Action.OpenInBrowser title="Open in Pocket Casts" icon={Icon.Globe} shortcut={{ modifiers: ["cmd"], key: "o" }} url={pocketCastsUrl(p)} />
                  <Action title="Toggle Detail" icon={Icon.Sidebar} shortcut={{ modifiers: ["cmd"], key: "d" }} onAction={() => setShowDetail((v) => !v)} />
                  {p.link && <Action.CopyToClipboard title="Copy Podcast Link" content={p.link} />}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action title="Refresh Podcast" icon={Icon.ArrowClockwise} onAction={() => refreshPodcast(p)} />
                  {refreshAll}
                  <Action
                    title="Unsubscribe"
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    onAction={() => unsubscribe(p)}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
