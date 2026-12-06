import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { Podcast, pocketCastsUrl, SearchCache, searchPodcasts } from "./api/endpoints";
import { EpisodeList } from "./components/EpisodeList";
import { PodcastItem } from "./components/PodcastItem";
import { usePodcastFiles, usePodcastList } from "./lib/hooks";
import { addFeedAndSubscribe, subscribe, unsubscribe } from "./lib/mutations";
import { CacheKey, readCache, writeCache } from "./lib/storage";
import { showErrorToast } from "./lib/toast";

const DEBOUNCE_MS = 400;
const isFeedUrl = (text: string) => /^https?:\/\/\S+$/i.test(text.trim());

export default function Command() {
  const [text, setText] = useState("");
  const [stored, setStored] = useState<SearchCache>();
  const [results, setResults] = useState<Podcast[]>();
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<Error>();
  const [showDetail, setShowDetail] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const requestId = useRef(0);
  const podcastList = usePodcastList();

  useEffect(() => {
    void readCache<SearchCache>(CacheKey.search).then((c) => c && setStored(c.data));
  }, []);

  useEffect(() => {
    const term = text.trim();
    const id = ++requestId.current;
    if (!term) {
      setResults(undefined);
      setSearching(false);
      setError(undefined);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      searchPodcasts(term)
        .then(async (found) => {
          if (id !== requestId.current) return;
          setResults(found);
          setError(undefined);
          const entry: SearchCache = { term, results: found };
          setStored(entry);
          await writeCache(CacheKey.search, entry).catch(() => undefined);
        })
        .catch((err: unknown) => {
          if (id !== requestId.current) return;
          setError(err instanceof Error ? err : new Error(String(err)));
          void showErrorToast(err, "Search failed");
        })
        .finally(() => {
          if (id === requestId.current) setSearching(false);
        });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const term = text.trim();
  const shown = term ? (results ?? []) : (stored?.results ?? []);
  const subscribed = new Set((podcastList.data ?? []).map((p) => p.uuid));

  // The selected result's podcast file supplies the HTML description (and warms Show Episodes).
  const selectedUuid = shown.some((p) => p.uuid === selectedId) ? (selectedId as string) : shown[0]?.uuid;
  const files = usePodcastFiles(selectedUuid ? [selectedUuid] : [], selectedUuid ? [selectedUuid] : []);

  const toggle = () => setShowDetail((v) => !v);
  const feedUrl = isFeedUrl(text) ? text.trim() : undefined;

  return (
    <List
      isLoading={searching}
      filtering={false}
      throttle
      onSearchTextChange={setText}
      onSelectionChange={setSelectedId}
      isShowingDetail={showDetail && shown.length > 0}
      searchBarPlaceholder="Search Pocket Casts, or paste a feed URL"
    >
      {feedUrl && (
        <List.Item
          id="add-feed"
          title="Add Feed"
          subtitle={feedUrl}
          icon={Icon.Plus}
          actions={
            <ActionPanel>
              <Action title="Add Feed and Subscribe" icon={Icon.Plus} onAction={() => addFeedAndSubscribe(feedUrl)} />
            </ActionPanel>
          }
        />
      )}
      {shown.length === 0 && !searching && !feedUrl ? (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.MagnifyingGlass}
          title={error ? "Search failed" : term ? "No Results" : "Search Pocket Casts"}
          description={error?.message ?? (term ? undefined : "Type to search for podcasts")}
        />
      ) : (
        <List.Section title={term ? "Results" : stored?.term ? `Last search: ${stored.term}` : undefined}>
          {shown.map((raw) => {
            const f = files[raw.uuid]?.data?.podcast;
            const p: Podcast = f
              ? { ...raw, descriptionHtml: raw.descriptionHtml || f.descriptionHtml, lastEpisodePublished: f.lastEpisodePublished }
              : raw;
            const isSubscribed = subscribed.has(p.uuid);
            return (
              <PodcastItem
                key={p.uuid}
                podcast={p}
                subtitle={p.author}
                isShowingDetail={showDetail}
                accessories={isSubscribed ? [{ tag: "Subscribed" }] : []}
                actions={
                  <ActionPanel title={p.title}>
                    <Action.Push
                      title="Show Episodes"
                      icon={Icon.List}
                      target={<EpisodeList podcastUuid={p.uuid} title={p.title} />}
                    />
                    {p.link && <Action.OpenInBrowser title="Open Homepage" url={p.link} />}
                    <Action.OpenInBrowser title="Open in Pocket Casts" icon={Icon.Globe} shortcut={{ modifiers: ["cmd"], key: "o" }} url={pocketCastsUrl(p)} />
                    {isSubscribed ? (
                      <Action
                        title="Unsubscribe"
                        icon={Icon.XMarkCircle}
                        style={Action.Style.Destructive}
                        onAction={() => unsubscribe(p)}
                      />
                    ) : (
                      <Action title="Subscribe" icon={Icon.PlusCircle} onAction={() => subscribe(p)} />
                    )}
                    {p.link && <Action.CopyToClipboard title="Copy Podcast Link" content={p.link} />}
                    <Action title="Toggle Detail" icon={Icon.Sidebar} shortcut={{ modifiers: ["cmd"], key: "d" }} onAction={toggle} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
