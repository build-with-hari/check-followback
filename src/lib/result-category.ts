export type ResultCategoryId =
  | "following"
  | "followers"
  | "notFollowingBack"
  | "peopleYouDontFollowBack"
  | "mutuals"
  | "pendingRequests"
  | "recentlyUnfollowed"
  | "lostFollowers"
  | "newFollowers"
  | "newlyFollowed"
  | "unfollowedByYou";

export const CATEGORY_LABELS: Record<ResultCategoryId, string> = {
  following: "Following",
  followers: "Followers",
  notFollowingBack: "Not Following Back",
  peopleYouDontFollowBack: "People You Don’t Follow Back",
  mutuals: "Mutuals",
  pendingRequests: "Pending Sent Requests",
  recentlyUnfollowed: "Recently Unfollowed",
  lostFollowers: "Lost Followers",
  newFollowers: "New Followers",
  newlyFollowed: "Newly Followed",
  unfollowedByYou: "Unfollowed by You",
};

export const CATEGORY_FILE_SLUGS: Record<ResultCategoryId, string> = {
  following: "following",
  followers: "followers",
  notFollowingBack: "not-following-back",
  peopleYouDontFollowBack: "people-you-dont-follow-back",
  mutuals: "mutuals",
  pendingRequests: "pending-sent-requests",
  recentlyUnfollowed: "recently-unfollowed",
  lostFollowers: "lost-followers",
  newFollowers: "new-followers",
  newlyFollowed: "newly-followed",
  unfollowedByYou: "unfollowed-by-you",
};
