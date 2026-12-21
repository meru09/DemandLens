"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { ApiError, fetchAuthenticatedJson } from "@/lib/api";
import { clearToken, getToken } from "@/lib/auth";
import {
  resolveSelectedDatasetId,
  shouldClearSelectedDataset,
} from "@/lib/workspace-selection";
import type {
  AuthUser,
  BusinessMembership,
  DatasetListItem,
} from "@/types/api";

const SELECTED_BUSINESS_KEY = "demandlens_selected_business_id";
const SELECTED_DATASET_KEY = "demandlens_selected_dataset_id";

type WorkspaceContextValue = {
  token: string | null;
  user: AuthUser | null;
  businesses: BusinessMembership[];
  pendingBusinesses: BusinessMembership[];
  selectedBusinessId: number | null;
  selectedBusiness: BusinessMembership | null;
  setSelectedBusinessId: (businessId: number | null) => void;
  datasets: DatasetListItem[];
  processedDatasets: DatasetListItem[];
  selectedDatasetId: number | null;
  selectedDataset: DatasetListItem | null;
  setSelectedDatasetId: (datasetId: number | null) => void;
  loading: boolean;
  datasetsLoading: boolean;
  error: string;
  datasetsError: string;
  requiresAuth: boolean;
  createBusiness: (businessName: string) => Promise<BusinessMembership>;
  renameBusiness: (
    businessId: number,
    businessName: string
  ) => Promise<BusinessMembership>;
  deleteBusiness: (businessId: number) => Promise<void>;
  refreshDatasets: () => Promise<void>;
  retryWorkspace: () => Promise<void>;
  signOut: () => void;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function readStoredId(key: string): number | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(key);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function writeStoredId(key: string, value: number | null) {
  if (typeof window === "undefined") return;
  if (value === null) {
    window.localStorage.removeItem(key);
  } else {
    window.localStorage.setItem(key, String(value));
  }
}

export function WorkspaceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [businesses, setBusinesses] = useState<BusinessMembership[]>([]);
  const [selectedBusinessId, setSelectedBusinessIdState] = useState<
    number | null
  >(null);
  const [datasets, setDatasets] = useState<DatasetListItem[]>([]);
  const [selectedDatasetId, setSelectedDatasetIdState] = useState<
    number | null
  >(null);

  const [loading, setLoading] = useState(true);
  const [datasetsLoading, setDatasetsLoading] = useState(false);
  const [error, setError] = useState("");
  const [datasetsError, setDatasetsError] = useState("");
  const [requiresAuth, setRequiresAuth] = useState(false);

  const setSelectedBusinessId = useCallback((businessId: number | null) => {
    const previousBusinessId = readStoredId(SELECTED_BUSINESS_KEY);
    setSelectedBusinessIdState(businessId);
    writeStoredId(SELECTED_BUSINESS_KEY, businessId);
    if (shouldClearSelectedDataset(previousBusinessId, businessId)) {
      setDatasets([]);
      setSelectedDatasetIdState(null);
      writeStoredId(SELECTED_DATASET_KEY, null);
    }
  }, []);

  const setSelectedDatasetId = useCallback((datasetId: number | null) => {
    setSelectedDatasetIdState(datasetId);
    writeStoredId(SELECTED_DATASET_KEY, datasetId);
  }, []);

  const signOut = useCallback(() => {
    clearToken();
    writeStoredId(SELECTED_BUSINESS_KEY, null);
    writeStoredId(SELECTED_DATASET_KEY, null);
    setToken(null);
    setUser(null);
    setBusinesses([]);
    setSelectedBusinessIdState(null);
    setDatasets([]);
    setSelectedDatasetIdState(null);
    setRequiresAuth(true);
    router.push("/login");
  }, [router]);

  const loadDatasetsForBusiness = useCallback(
    async (
      businessId: number,
      authToken: string,
      signal?: AbortSignal
    ) => {
      await Promise.resolve();
      if (signal?.aborted) return;
      setDatasetsLoading(true);
      setDatasetsError("");

      try {
        const list = await fetchAuthenticatedJson<DatasetListItem[]>(
          `/businesses/${businessId}/datasets`,
          authToken,
          { signal }
        );
        if (signal?.aborted) return;

        setDatasets(list);
        const processed = list.filter(
          (item) => item.status.toLowerCase() === "processed"
        );
        const storedDatasetId = readStoredId(SELECTED_DATASET_KEY);

        setSelectedDatasetIdState((currentId) => {
          const resolvedId = resolveSelectedDatasetId(
            processed,
            currentId,
            storedDatasetId
          );
          writeStoredId(SELECTED_DATASET_KEY, resolvedId);
          return resolvedId;
        });
      } catch (err) {
        if (signal?.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          clearToken();
          setRequiresAuth(true);
          setToken(null);
          return;
        }
        setDatasets([]);
        setDatasetsError(
          err instanceof Error
            ? err.message
            : "Could not load datasets for this workspace."
        );
      } finally {
        if (!signal?.aborted) {
          setDatasetsLoading(false);
        }
      }
    },
    []
  );

  const loadWorkspace = useCallback(async () => {
    await Promise.resolve();
    const storedToken = getToken();
    if (!storedToken) {
      setToken(null);
      setUser(null);
      setBusinesses([]);
      setDatasets([]);
      setRequiresAuth(true);
      setLoading(false);
      return;
    }

    setToken(storedToken);
    setRequiresAuth(false);
    setLoading(true);
    setError("");

    try {
      const [me, membershipList] = await Promise.all([
        fetchAuthenticatedJson<AuthUser>("/auth/me", storedToken),
        fetchAuthenticatedJson<BusinessMembership[]>(
          "/businesses",
          storedToken
        ),
      ]);

      const approvedList = membershipList.filter(
        (b) => (b.status ?? "APPROVED") === "APPROVED"
      );

      setUser(me);
      setBusinesses(membershipList);

      const storedBusinessId = readStoredId(SELECTED_BUSINESS_KEY);
      const nextBusinessId =
        storedBusinessId !== null &&
        approvedList.some((b) => b.business_id === storedBusinessId)
          ? storedBusinessId
          : (approvedList[0]?.business_id ?? null);

      setSelectedBusinessId(nextBusinessId);

      if (nextBusinessId === null) {
        setDatasets([]);
        setSelectedDatasetId(null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearToken();
        setToken(null);
        setUser(null);
        setBusinesses([]);
        setRequiresAuth(true);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load your DemandLens workspace."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [setSelectedBusinessId, setSelectedDatasetId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        return loadWorkspace();
      }
    });
    return () => {
      active = false;
    };
  }, [loadWorkspace]);

  useEffect(() => {
    if (!token || selectedBusinessId === null) {
      return;
    }

    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) {
        return loadDatasetsForBusiness(
          selectedBusinessId,
          token,
          controller.signal
        );
      }
    });

    return () => controller.abort();
  }, [token, selectedBusinessId, loadDatasetsForBusiness]);

  const createBusiness = useCallback(
    async (businessName: string) => {
      if (!token) {
        throw new ApiError("Authentication required.", 401);
      }
      const created = await fetchAuthenticatedJson<BusinessMembership>(
        "/businesses",
        token,
        {
          method: "POST",
          body: JSON.stringify({ business_name: businessName.trim() }),
        }
      );
      setBusinesses((prev) => [...prev, created]);
      setSelectedBusinessId(created.business_id);
      return created;
    },
    [token, setSelectedBusinessId]
  );

  const renameBusiness = useCallback(
    async (businessId: number, businessName: string) => {
      if (!token) {
        throw new ApiError("Authentication required.", 401);
      }
      const updated = await fetchAuthenticatedJson<BusinessMembership>(
        `/businesses/${businessId}`,
        token,
        {
          method: "PATCH",
          body: JSON.stringify({ business_name: businessName.trim() }),
        }
      );
      setBusinesses((prev) =>
        prev.map((b) =>
          b.business_id === businessId
            ? { ...b, business_name: updated.business_name }
            : b
        )
      );
      return updated;
    },
    [token]
  );

  const deleteBusiness = useCallback(
    async (businessId: number) => {
      if (!token) {
        throw new ApiError("Authentication required.", 401);
      }
      await fetchAuthenticatedJson(`/businesses/${businessId}`, token, {
        method: "DELETE",
      });
      setBusinesses((prev) => {
        const remaining = prev.filter((b) => b.business_id !== businessId);
        if (selectedBusinessId === businessId) {
          const nextId = remaining[0]?.business_id ?? null;
          setSelectedBusinessId(nextId);
        }
        return remaining;
      });
    },
    [token, selectedBusinessId, setSelectedBusinessId]
  );

  const refreshDatasets = useCallback(async () => {
    if (!token || selectedBusinessId === null) return;
    await loadDatasetsForBusiness(selectedBusinessId, token);
  }, [token, selectedBusinessId, loadDatasetsForBusiness]);

  const retryWorkspace = useCallback(async () => {
    await loadWorkspace();
  }, [loadWorkspace]);

  const processedDatasets = useMemo(
    () =>
      datasets.filter((item) => item.status.toLowerCase() === "processed"),
    [datasets]
  );

  const approvedBusinesses = useMemo(
    () => businesses.filter((b) => (b.status ?? "APPROVED") === "APPROVED"),
    [businesses]
  );

  const pendingBusinesses = useMemo(
    () => businesses.filter((b) => b.status === "PENDING"),
    [businesses]
  );

  const selectedBusiness = useMemo(
    () =>
      approvedBusinesses.find((b) => b.business_id === selectedBusinessId) ??
      null,
    [approvedBusinesses, selectedBusinessId]
  );

  const selectedDataset = useMemo(
    () =>
      processedDatasets.find((d) => d.dataset_id === selectedDatasetId) ??
      datasets.find((d) => d.dataset_id === selectedDatasetId) ??
      null,
    [processedDatasets, datasets, selectedDatasetId]
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      token,
      user,
      businesses: approvedBusinesses,
      pendingBusinesses,
      selectedBusinessId,
      selectedBusiness,
      setSelectedBusinessId,
      datasets,
      processedDatasets,
      selectedDatasetId,
      selectedDataset,
      setSelectedDatasetId,
      loading,
      datasetsLoading,
      error,
      datasetsError,
      requiresAuth,
      createBusiness,
      renameBusiness,
      deleteBusiness,
      refreshDatasets,
      retryWorkspace,
      signOut,
    }),
    [
      token,
      user,
      approvedBusinesses,
      pendingBusinesses,
      selectedBusinessId,
      selectedBusiness,
      setSelectedBusinessId,
      datasets,
      processedDatasets,
      selectedDatasetId,
      selectedDataset,
      setSelectedDatasetId,
      loading,
      datasetsLoading,
      error,
      datasetsError,
      requiresAuth,
      createBusiness,
      renameBusiness,
      deleteBusiness,
      refreshDatasets,
      retryWorkspace,
      signOut,
    ]
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider.");
  }
  return context;
}
