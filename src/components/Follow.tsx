import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api";
import { queryClient } from "../lib/queries";
import { t } from "../lib/i18n";
import { blockedMessage } from "./Block";

/** プロフィールの「フォローする / フォロー中」。フォローすると、その人が出品したときにお知らせが届く。 */
export function FollowButton({ userId }: { userId: string }) {
  const q = useQuery({ queryKey: ["follow", userId], queryFn: ({ signal }) => api.followState(userId, signal), staleTime: 60_000 });
  const set = useMutation({
    mutationFn: (on: boolean) => api.setFollow(userId, on),
    onSuccess: (on) => {
      queryClient.setQueryData(["follow", userId], on);
      void queryClient.invalidateQueries({ queryKey: ["user", userId] }); // フォロワー数
      void queryClient.invalidateQueries({ queryKey: ["myFollowing"] });
    },
  });
  if (q.data === undefined) return null;
  const on = q.data;
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <button
        type="button"
        className={on ? "btn btn-sub" : "btn"}
        aria-pressed={on}
        onClick={() => set.mutate(!on)}
        disabled={set.isPending}
      >
        {on ? t("フォロー中") : t("フォローする")}
      </button>
      {set.isError && (
        <span className="err-inline" role="alert">
          {set.error instanceof ApiError && set.error.code === "blocked" ? blockedMessage() : t("できませんでした。")}
        </span>
      )}
    </span>
  );
}
