import { Image, View } from "react-native";

import type { FeedItem } from "@padosan/client";

import { PadosanText } from "../../theme/typography";

type PostCardProps = {
  post: FeedItem;
};

const typeLabels: Record<FeedItem["type"], string> = {
  GENERAL: "Galli update",
  ALERT: "Heads up",
  RECOMMENDATION: "Neighbor pick",
  MARKETPLACE: "Bazaar",
  EVENT: "Happening",
  POLL: "Quick poll",
};

const typeStyles: Record<FeedItem["type"], string> = {
  GENERAL: "bg-app-bg text-sub",
  ALERT: "bg-accent-warm/10 text-accent-warm",
  RECOMMENDATION: "bg-brand-primary/10 text-brand-primary",
  MARKETPLACE: "bg-accent-warm/10 text-accent-warm",
  EVENT: "bg-brand-primary/10 text-brand-primary",
  POLL: "bg-app-bg text-brand-primary",
};

function compactCommentCopy(count: number) {
  if (count === 0) {
    return "Break the ice";
  }

  if (count === 1) {
    return "1 neighbor joined in";
  }

  return `${count} neighbors joined in`;
}

/**
 * Mobile PostCard mirrors the web card but tightens the geometry for a more
 * mature product language. The card/media use `rounded-lg` or `rounded-md`;
 * only the avatar remains circular because that convention improves identity
 * recognition in dense social feeds.
 */
export function PostCard({ post }: PostCardProps) {
  const displayName = post.author.displayName || "A neighbor nearby";
  const leadImage = post.imageUrls[0];

  return (
    <View className="mx-4 mt-4 rounded-lg bg-white px-4 pb-4 pt-5">
      <View className="flex-row items-start">
        <View className="h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-brand-primary/10">
          {post.author.avatarUrl ? (
            <Image source={{ uri: post.author.avatarUrl }} className="h-full w-full" />
          ) : (
            <PadosanText className="text-sm text-brand-primary" weight="semiBold">
              {displayName.slice(0, 1).toUpperCase()}
            </PadosanText>
          )}
        </View>

        <View className="ml-3 min-w-0 flex-1">
          <View className="flex-row items-start justify-between">
            <View className="min-w-0 flex-1 pr-2">
              <PadosanText className="text-[15px] text-main" weight="semiBold">
                {displayName}
              </PadosanText>
              <PadosanText className="mt-0.5 text-xs text-sub">
                {post.isOptimistic ? "Posting to your mohalla" : "Just now"}
              </PadosanText>
            </View>

            <View className={`rounded px-2.5 py-1 ${typeStyles[post.type]}`}>
              <PadosanText className="text-[11px]" weight="semiBold">
                {typeLabels[post.type]}
              </PadosanText>
            </View>
          </View>

          {post.title ? (
            <PadosanText className="mt-4 text-base leading-6 text-main" weight="semiBold">
              {post.title}
            </PadosanText>
          ) : null}

          <PadosanText className="mt-2 text-[15px] leading-6 text-main/75">
            {post.bodyPreview}
          </PadosanText>

          {leadImage ? (
            <Image source={{ uri: leadImage }} className="mt-4 h-48 w-full rounded-md" />
          ) : null}

          <View className="mt-4 flex-row items-center justify-between border-t border-text-sub/15 pt-3">
            <PadosanText className="text-xs text-sub">{compactCommentCopy(post.commentCount)}</PadosanText>
            <View className="rounded bg-accent-warm/10 px-3 py-1.5">
              <PadosanText className="text-xs text-accent-warm" weight="semiBold">
                Join charcha
              </PadosanText>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

export function PostCardSkeleton() {
  return (
    <View className="mx-4 mt-4 rounded-lg bg-white px-4 pb-4 pt-5">
      <View className="flex-row items-start">
        <View className="h-11 w-11 rounded-full bg-text-sub/10" />
        <View className="ml-3 flex-1">
          <View className="h-4 w-32 rounded bg-text-sub/10" />
          <View className="mt-2 h-3 w-20 rounded bg-text-sub/10" />
          <View className="mt-5 h-5 w-8/12 rounded bg-text-sub/10" />
          <View className="mt-4 h-3.5 w-full rounded bg-text-sub/10" />
          <View className="mt-2 h-3.5 w-10/12 rounded bg-text-sub/10" />
          <View className="mt-5 h-10 w-full rounded-md bg-text-sub/10" />
        </View>
      </View>
    </View>
  );
}
