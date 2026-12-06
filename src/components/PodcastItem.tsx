import { List } from "@raycast/api";
import { ReactElement } from "react";
import { Podcast } from "../api/endpoints";
import { formatDate } from "../lib/format";
import { pinyinKeywords } from "../lib/keywords";
import { podcastMarkdown } from "../lib/show-notes";
import { podcastIcon } from "./EpisodeItem";

export function PodcastListDetail({ podcast: p }: { podcast: Podcast }) {
  const latest = formatDate(p.lastEpisodePublished);
  return (
    <List.Item.Detail
      markdown={podcastMarkdown(p)}
      metadata={
        <List.Item.Detail.Metadata>
          {p.author ? <List.Item.Detail.Metadata.Label title="Author" text={p.author} /> : null}
          {p.link ? <List.Item.Detail.Metadata.Link title="Website" text={p.link} target={p.link} /> : null}
          {latest ? <List.Item.Detail.Metadata.Label title="Latest Episode" text={latest} /> : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

export interface PodcastItemProps {
  podcast: Podcast;
  isShowingDetail: boolean;
  subtitle?: string;
  accessories?: List.Item.Accessory[];
  actions: ReactElement;
}

export function PodcastItem({ podcast: p, isShowingDetail, subtitle, accessories, actions }: PodcastItemProps) {
  return (
    <List.Item
      id={p.uuid}
      title={p.title || "Untitled podcast"}
      subtitle={subtitle}
      icon={podcastIcon(p.uuid)}
      keywords={pinyinKeywords(p.title, p.author)}
      accessories={accessories}
      detail={isShowingDetail ? <PodcastListDetail podcast={p} /> : undefined}
      actions={actions}
    />
  );
}
