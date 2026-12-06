import { Detail, Icon, Image, List } from "@raycast/api";
import { ReactElement } from "react";
import { artworkUrl, Episode, PodcastFile } from "../api/endpoints";
import { formatDate, formatDuration, formatProgress, formatRelativeDate } from "../lib/format";
import { pinyinKeywords } from "../lib/keywords";
import { episodeMarkdown } from "../lib/show-notes";

/** Fill fields an endpoint lacks (show notes, artwork, duration, podcast title) from the podcast file. */
export function withPodcastFile(e: Episode, file: PodcastFile | undefined, podcastTitle?: string): Episode {
  const fromFile = file?.episodes.find((x) => x.uuid === e.uuid);
  return {
    ...e,
    podcastTitle: e.podcastTitle || podcastTitle || file?.podcast.title || "",
    duration: e.duration || fromFile?.duration || 0,
    published: e.published || fromFile?.published || "",
    url: e.url || fromFile?.url || "",
    showNotes: e.showNotes ?? fromFile?.showNotes,
    image: e.image ?? fromFile?.image,
    slug: e.slug ?? fromFile?.slug,
    podcastSlug: e.podcastSlug ?? fromFile?.podcastSlug ?? file?.podcast.slug,
  };
}

export function podcastIcon(podcastUuid: string): Image.ImageLike {
  return podcastUuid ? { source: artworkUrl(podcastUuid, 200), fallback: Icon.Microphone } : Icon.Microphone;
}

type MetadataRow = { kind: "label"; title: string; text: string } | { kind: "link"; title: string; text: string; target: string };

function metadataRows(e: Episode, upNextIndex: number, upNextLength: number): MetadataRow[] {
  const rows: MetadataRow[] = [];
  if (e.podcastTitle) rows.push({ kind: "label", title: "Podcast", text: e.podcastTitle });
  const date = formatDate(e.published);
  if (date) rows.push({ kind: "label", title: "Published", text: date });
  rows.push({ kind: "label", title: "Duration", text: formatDuration(e.duration) });
  if (e.playedUpTo && e.playedUpTo > 0) {
    rows.push({ kind: "label", title: "Progress", text: formatProgress(e.playedUpTo, e.duration) });
  }
  if (upNextIndex >= 0) rows.push({ kind: "label", title: "Up Next", text: `${upNextIndex + 1} of ${upNextLength}` });
  if (e.url) rows.push({ kind: "link", title: "Audio", text: e.url, target: e.url });
  return rows;
}

export interface EpisodeViewProps {
  episode: Episode;
  /** Position in Up Next, -1 when not queued. */
  upNextIndex: number;
  upNextLength: number;
  notesLoading?: boolean;
}

export function EpisodeListDetail({ episode, upNextIndex, upNextLength, notesLoading }: EpisodeViewProps) {
  const rows = metadataRows(episode, upNextIndex, upNextLength);
  return (
    <List.Item.Detail
      markdown={episodeMarkdown(episode, notesLoading)}
      metadata={
        <List.Item.Detail.Metadata>
          {rows.map((r) =>
            r.kind === "link" ? (
              <List.Item.Detail.Metadata.Link key={r.title} title={r.title} text={r.text} target={r.target} />
            ) : (
              <List.Item.Detail.Metadata.Label key={r.title} title={r.title} text={r.text} />
            ),
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

/** Full-screen show notes (the "Show Notes" action). */
export function EpisodeDetail({
  episode,
  upNextIndex,
  upNextLength,
  notesLoading,
  actions,
}: EpisodeViewProps & { actions?: ReactElement }) {
  const rows = metadataRows(episode, upNextIndex, upNextLength);
  return (
    <Detail
      navigationTitle={episode.title}
      markdown={episodeMarkdown(episode, notesLoading)}
      metadata={
        <Detail.Metadata>
          {rows.map((r) =>
            r.kind === "link" ? (
              <Detail.Metadata.Link key={r.title} title={r.title} text={r.text} target={r.target} />
            ) : (
              <Detail.Metadata.Label key={r.title} title={r.title} text={r.text} />
            ),
          )}
        </Detail.Metadata>
      }
      actions={actions}
    />
  );
}

export interface EpisodeItemProps extends EpisodeViewProps {
  isShowingDetail: boolean;
  /** Show podcast artwork as the icon and the podcast title as subtitle (Latest, Up Next). */
  showPodcast?: boolean;
  /** Up Next shows progress instead of duration and no "Up Next" tag. */
  inUpNextView?: boolean;
  actions: ReactElement;
}

export function EpisodeItem(props: EpisodeItemProps) {
  const { episode: e, upNextIndex, isShowingDetail, showPodcast, inUpNextView, actions } = props;
  const accessories: List.Item.Accessory[] = [];
  if (inUpNextView) {
    accessories.push({
      text: e.playedUpTo && e.playedUpTo > 0 ? formatProgress(e.playedUpTo, e.duration) : formatDuration(e.duration),
    });
  } else {
    if (upNextIndex >= 0) accessories.push({ tag: "Up Next" });
    accessories.push({ text: formatDuration(e.duration) });
    accessories.push({ text: formatRelativeDate(e.published), tooltip: formatDate(e.published) });
  }
  return (
    <List.Item
      id={e.uuid}
      title={e.title || "Untitled episode"}
      subtitle={showPodcast ? e.podcastTitle : undefined}
      icon={showPodcast ? podcastIcon(e.podcastUuid) : undefined}
      keywords={pinyinKeywords(e.title, e.podcastTitle)}
      accessories={accessories}
      detail={isShowingDetail ? <EpisodeListDetail {...props} /> : undefined}
      actions={actions}
    />
  );
}
