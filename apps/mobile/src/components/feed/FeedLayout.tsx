import { useEffect, useRef } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";

import { useAuthStore, useFeedStore, type FeedItem, type FeedPostType } from "@padosan/client";

import tailwindConfig from "../../../../../tailwind.config";
import { PadosanText } from "../../theme/typography";
import { PostCard, PostCardSkeleton } from "./PostCard";

const colors = tailwindConfig.theme.extend.colors as Record<string, string>;

const filters: Array<{ label: string; type: FeedPostType | null }> = [
  { label: "All buzz", type: null },
  { label: "Heads up", type: "ALERT" },
  { label: "Events", type: "EVENT" },
  { label: "Picks", type: "RECOMMENDATION" },
  { label: "Bazaar", type: "MARKETPLACE" },
];

type FeedLayoutProps = {
  initialLimit?: number;
};

function EmptyState({
  body,
  title,
}: {
  body: string;
  title: string;
}) {
  return (
    /* Sharp but spacious: mobile empty states use `rounded-lg`, not oversized
       rounded corners, and rely on padding to stay warm. */
    <View className="mx-4 mt-4 rounded-lg bg-white px-5 py-8">
      <PadosanText className="text-lg text-main" weight="semiBold">
        {title}
      </PadosanText>
      <PadosanText className="mt-2 text-sm leading-6 text-sub">{body}</PadosanText>
    </View>
  );
}

export function FeedLayout({ initialLimit = 15 }: FeedLayoutProps) {
  const authStatus = useAuthStore((state) => state.status);
  const authUser = useAuthStore((state) => state.user);
  const hydrateAuth = useAuthStore((state) => state.hydrate);

  const items = useFeedStore((state) => state.items);
  const activeType = useFeedStore((state) => state.activeType);
  const pageInfo = useFeedStore((state) => state.pageInfo);
  const isInitialLoading = useFeedStore((state) => state.isInitialLoading);
  const isRefreshing = useFeedStore((state) => state.isRefreshing);
  const isLoadingMore = useFeedStore((state) => state.isLoadingMore);
  const error = useFeedStore((state) => state.error);
  const fetchFirstPage = useFeedStore((state) => state.fetchFirstPage);
  const refresh = useFeedStore((state) => state.refresh);
  const fetchNextPage = useFeedStore((state) => state.fetchNextPage);

  const requestedInitialFeed = useRef(false);
  const isAuthenticated = authStatus === "authenticated";
  const hasNeighborhood = Boolean(authUser?.neighborhoodId);
  const isAuthChecking = authStatus === "idle" || authStatus === "hydrating";
  const showSkeleton = isInitialLoading || isAuthChecking;

  useEffect(() => {
    if (authStatus === "idle") {
      void hydrateAuth();
    }
  }, [authStatus, hydrateAuth]);

  useEffect(() => {
    if (!isAuthenticated || !hasNeighborhood) {
      requestedInitialFeed.current = false;
      return;
    }

    if (requestedInitialFeed.current) {
      return;
    }

    requestedInitialFeed.current = true;
    void fetchFirstPage({ limit: initialLimit });
  }, [fetchFirstPage, hasNeighborhood, initialLimit, isAuthenticated]);

  const handleFilterChange = (type: FeedPostType | null) => {
    if (type === activeType) {
      return;
    }

    requestedInitialFeed.current = true;
    void fetchFirstPage({ type, limit: initialLimit });
  };

  const renderItem = ({ item }: { item: FeedItem }) => <PostCard post={item} />;

  if (showSkeleton) {
    return (
      <View className="flex-1 bg-app-bg">
        <PadosanText className="mx-4 mt-3 text-sm text-sub">
          Seeing what's buzzing in the neighborhood...
        </PadosanText>
        {Array.from({ length: 4 }).map((_, index) => (
          <PostCardSkeleton key={index} />
        ))}
      </View>
    );
  }

  return (
    <FlatList
      className="flex-1 bg-app-bg"
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={() => void refresh()}
          tintColor={colors["brand-primary"]}
        />
      }
      ListHeaderComponent={
        <View className="px-4 pt-3">
          <FlatList
            horizontal
            data={filters}
            keyExtractor={(item) => item.label}
            showsHorizontalScrollIndicator={false}
            renderItem={({ item }) => {
              const isActive = item.type === activeType;

              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  onPress={() => handleFilterChange(item.type)}
                  className={`mr-2 min-h-10 justify-center rounded-md px-3 ${
                    isActive ? "bg-brand-primary" : "bg-white"
                  }`}
                >
                  <PadosanText
                    className={isActive ? "text-sm text-white" : "text-sm text-sub"}
                    weight="semiBold"
                  >
                    {item.label}
                  </PadosanText>
                </Pressable>
              );
            }}
          />
        </View>
      }
      ListEmptyComponent={
        !isAuthenticated ? (
          <EmptyState
            title="A quick phone check, then the galli opens up"
            body="Sign in to see posts from your verified neighborhood."
          />
        ) : !hasNeighborhood ? (
          <EmptyState
            title="Which mohalla is home?"
            body="We only show posts from your verified neighborhood, so the feed stays close to home."
          />
        ) : error ? (
          <EmptyState title="The feed took a chai break" body={error} />
        ) : (
          <EmptyState
            title="It's quiet in the galli today"
            body="Be the first to share a recommendation, a heads up, or something useful nearby."
          />
        )
      }
      ListFooterComponent={
        isLoadingMore ? (
          <View className="py-5">
            <ActivityIndicator color={colors["brand-primary"]} />
          </View>
        ) : null
      }
      onEndReached={() => {
        if (pageInfo.hasNextPage) {
          void fetchNextPage();
        }
      }}
      onEndReachedThreshold={0.4}
      contentContainerStyle={{ paddingBottom: 28 }}
    />
  );
}
