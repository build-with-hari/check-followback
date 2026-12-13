export type TimestampMap = Record<string, number | null | undefined>;

export type FollowAccount = {
  username: string;
  youFollowedAt: number | null;
  followedYouAt: number | null;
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
};

export function compareFollowLists(
  followingUsernames: string[],
  followerUsernames: string[],
  followingTimestamps: TimestampMap = {},
  followerTimestamps: TimestampMap = {},
): CompareResult {
  const followingSet = new Set(followingUsernames);
  const followerSet = new Set(followerUsernames);

  const followingSorted = [...followingSet].sort((a, b) => a.localeCompare(b));
  const followersSorted = [...followerSet].sort((a, b) => a.localeCompare(b));

  const notFollowingBack = followingSorted.filter((u) => !followerSet.has(u));
  const peopleYouDontFollowBack = followersSorted.filter((u) => !followingSet.has(u));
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

  return {
    notFollowingBack,
    peopleYouDontFollowBack,
    mutuals,
    followingAccounts: followingSorted.map(toAccount),
    followerAccounts: followersSorted.map(toAccount),
    notFollowingBackAccounts: notFollowingBack.map(toAccount),
    peopleYouDontFollowBackAccounts: peopleYouDontFollowBack.map(toAccount),
    mutualAccounts: mutuals.map(toAccount),
  };
}
