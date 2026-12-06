import { Action, ActionPanel, Icon } from "@raycast/api";
import { ReactNode } from "react";
import { Episode, episodePocketCastsUrl } from "../api/endpoints";
import { addToUpNext, archiveEpisode, markAsPlayed, removeFromUpNext } from "../lib/mutations";
import { EpisodeDetail } from "./EpisodeItem";
import { EpisodeList } from "./EpisodeList";

export type EpisodeContext = "episodes" | "latest" | "upNext" | "detail";

export interface EpisodeActionsProps {
  episode: Episode;
  /** Position in Up Next, -1 when not queued. */
  upNextIndex: number;
  upNextLength: number;
  context: EpisodeContext;
  notesLoading?: boolean;
  onToggleDetail?: () => void;
  /** View-specific actions (Refresh, ...), appended in their own section. */
  children?: ReactNode;
}

export function EpisodeActions(props: EpisodeActionsProps) {
  const { episode, upNextIndex, upNextLength, context, notesLoading, onToggleDetail, children } = props;
  const inUpNext = context === "upNext";
  // In Up Next, Play Now does nothing on the first item and Play Next nothing on the first two.
  const showPlayNow = !(inUpNext && upNextIndex === 0);
  const showPlayNext = !(inUpNext && upNextIndex >= 0 && upNextIndex <= 1);

  return (
    <ActionPanel title={episode.title}>
      <ActionPanel.Section>
        {!inUpNext && (
          <Action title="Play Last" icon={Icon.PlusCircle} onAction={() => addToUpNext("play_last", episode)} />
        )}
        {showPlayNext && (
          <Action title="Play Next" icon={Icon.ArrowUpCircle} onAction={() => addToUpNext("play_next", episode)} />
        )}
        {showPlayNow && <Action title="Play Now" icon={Icon.Play} onAction={() => addToUpNext("play_now", episode)} />}
        {inUpNext && (
          <Action title="Remove from Up Next" icon={Icon.MinusCircle} onAction={() => removeFromUpNext(episode)} />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {context !== "detail" && (
          <Action.Push
            title="Show Notes"
            icon={Icon.Document}
            shortcut={{ modifiers: ["cmd"], key: "i" }}
            target={
              <EpisodeDetail
                episode={episode}
                upNextIndex={upNextIndex}
                upNextLength={upNextLength}
                notesLoading={notesLoading}
                actions={<EpisodeActions {...props} context="detail" onToggleDetail={undefined} />}
              />
            }
          />
        )}
        {episode.podcastUuid && (
          <Action.OpenInBrowser title="Open in Pocket Casts" icon={Icon.Globe} shortcut={{ modifiers: ["cmd"], key: "o" }} url={episodePocketCastsUrl(episode)} />
        )}
        {context !== "episodes" && episode.podcastUuid && (
          <Action.Push
            title="Show Podcast"
            icon={Icon.Microphone}
            target={<EpisodeList podcastUuid={episode.podcastUuid} title={episode.podcastTitle} />}
          />
        )}
        <Action title="Mark as Played" icon={Icon.CheckCircle} onAction={() => markAsPlayed(episode)} />
        <Action title="Archive" icon={Icon.Tray} onAction={() => archiveEpisode(episode)} />
        {episode.url && <Action.CopyToClipboard title="Copy Audio URL" content={episode.url} />}
        {onToggleDetail && <Action title="Toggle Detail" icon={Icon.Sidebar} shortcut={{ modifiers: ["cmd"], key: "d" }} onAction={onToggleDetail} />}
      </ActionPanel.Section>
      {children && <ActionPanel.Section>{children}</ActionPanel.Section>}
    </ActionPanel>
  );
}
