import { ListSkeleton } from "@/components/skeletons";
import { LOADING_COPY } from "@/lib/copy/loading";

export default function Loading() {
  return <ListSkeleton label={LOADING_COPY.pages.projects} />;
}
