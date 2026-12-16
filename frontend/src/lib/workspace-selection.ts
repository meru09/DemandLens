import type { DatasetListItem } from "@/types/api";

export function shouldClearSelectedDataset(
  previousBusinessId: number | null,
  nextBusinessId: number | null
): boolean {
  return previousBusinessId !== nextBusinessId;
}

export function resolveSelectedDatasetId(
  processedDatasets: Pick<DatasetListItem, "dataset_id">[],
  currentId: number | null,
  storedId: number | null
): number | null {
  const candidateId = currentId ?? storedId;
  if (
    candidateId !== null &&
    processedDatasets.some((item) => item.dataset_id === candidateId)
  ) {
    return candidateId;
  }
  return processedDatasets[0]?.dataset_id ?? null;
}
