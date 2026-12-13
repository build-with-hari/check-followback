import { normalizeTimestampSeconds } from "./instagram-username";

export type TimestampMap = Record<string, number | null | undefined>;

export type FollowAccount = {
  username: string;
  youFollowedAt: number | null;
  followedYouAt: number | null;
  /** Used for non-follow events like pending sent requests or recently unfollowed logs. */
  eventAt?: number | null;
};

export type CompareResult = {
  notFollowingBack: string[];
  peopleYouDontFollowBack: string[];
  mutuals: string[];
  followingAccounts: FollowAccount[];
  followerAccounts: FollowAccount[];
  notFollowingBackAccounts: FollowAccount[];
  peopleYouDontFollowBackAccounts: FollowAccount[];
  mutualAccounts: FollowAccount[];
  pendingRequestAccounts: FollowAccount[];
  recentlyUnfollowedAccounts: FollowAccount[];
};

export type ExportInsights = {
  followBackRatio: number;
  oldestFollower: FollowAccount | null;
  newestFollower: FollowAccount | null;
};

export type MutualFollowDirection = "they_first" | "you_first" | "same" | null;

export function getMutualFollowDirection(
  account: FollowAccount,
): MutualFollowDirection {
  const you = normalizeTimestampSeconds(account.youFollowedAt);
  const them = normalizeTimestampSeconds(account.followedYouAt);
  if (you === null || them === null) return null;
  if (them < you) return "they_first";
  if (you < them) return "you_first";
  return "same";
}

export function computeExportInsights(params: {
  followingAccounts: FollowAccount[];
  followerAccounts: FollowAccount[];
  mutualAccounts: FollowAccount[];
}): ExportInsights {
  const totalFollowing = params.followingAccounts.length;
  const followBackRatio =
    totalFollowing > 0
      ? (params.mutualAccounts.length / totalFollowing) * 100
      : 0;

  let oldestFollower: FollowAccount | null = null;
  let oldestTs = Infinity;
  let newestFollower: FollowAccount | null = null;
  let newestTs = -Infinity;

  for (const account of params.followerAccounts) {
    const ts = normalizeTimestampSeconds(account.followedYouAt);
    if (ts === null) continue;
    if (ts < oldestTs) {
      oldestTs = ts;
      oldestFollower = account;
    }
    if (ts > newestTs) {
      newestTs = ts;
      newestFollower = account;
    }
  }

  return {
    followBackRatio,
    oldestFollower,
    newestFollower,
  };
}

export function compareFollowLists(
  followingUsernames: string[],
  followerUsernames: string[],
  followingTimestamps: TimestampMap = {},
  followerTimestamps: TimestampMap = {},
  pendingRequestUsernames: string[] = [],
  pendingRequestTimestamps: TimestampMap = {},
  recentlyUnfollowedUsernames: string[] = [],
  recentlyUnfollowedTimestamps: TimestampMap = {},
): CompareResult {
  const followingSet = new Set(followingUsernames);
  const followerSet = new Set(followerUsernames);

  const followingSorted = [...followingSet].sort((a, b) => a.localeCompare(b));
  const followersSorted = [...followerSet].sort((a, b) => a.localeCompare(b));

  const notFollowingBack = followingSorted.filter((u) => !followerSet.has(u));
  const peopleYouDontFollowBack = followersSorted.filter(
    (u) => !followingSet.has(u),
  );
  const mutuals = followingSorted.filter((u) => followerSet.has(u));

  const toAccount = (username: string): FollowAccount => ({
    username,
    youFollowedAt: followingSet.has(username)
      ? (followingTimestamps[username] ?? null)
      : null,
    followedYouAt: followerSet.has(username)
      ? (followerTimestamps[username] ?? null)
      : null,
  });

  const pendingSorted = [...new Set(pendingRequestUsernames)].sort((a, b) =>
    a.localeCompare(b),
  );
  const unfollowedSorted = [...new Set(recentlyUnfollowedUsernames)].sort(
    (a, b) => a.localeCompare(b),
  );

  return {
    notFollowingBack,
    peopleYouDontFollowBack,
    mutuals,
    followingAccounts: followingSorted.map(toAccount),
    followerAccounts: followersSorted.map(toAccount),
    notFollowingBackAccounts: notFollowingBack.map(toAccount),
    peopleYouDontFollowBackAccounts: peopleYouDontFollowBack.map(toAccount),
    mutualAccounts: mutuals.map(toAccount),
    pendingRequestAccounts: pendingSorted.map((username) => ({
      username,
      youFollowedAt: null,
      followedYouAt: null,
      eventAt: pendingRequestTimestamps[username] ?? null,
    })),
    recentlyUnfollowedAccounts: unfollowedSorted.map((username) => ({
      username,
      youFollowedAt: null,
      followedYouAt: null,
      eventAt: recentlyUnfollowedTimestamps[username] ?? null,
    })),
  };
}
