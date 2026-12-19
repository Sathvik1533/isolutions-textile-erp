import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { orgSetupService } from './orgSetupService';
import type { OrganizationInfo, OrganizationSetupService, OrgSetupContextValue } from './types';

const UNMANAGED_ORG_SETUP_CONTEXT: OrgSetupContextValue = {
  managed: false,
  isLoading: false,
  organization: null,
  saveOrganization: (workspaceCode: string) => orgSetupService.saveOrganization(workspaceCode),
  clearOrganization: () => orgSetupService.clearOrganization(),
};

const OrgSetupContext = createContext<OrgSetupContextValue | null>(null);

export interface OrgSetupProviderProps {
  readonly children: React.ReactNode;
  readonly service?: OrganizationSetupService;
}

export function OrgSetupProvider({ children, service = orgSetupService }: OrgSetupProviderProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [organization, setOrganization] = useState<OrganizationInfo | null>(null);
  const mountedRef = useRef(true);
  const seqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    const readSeq = seqRef.current;

    service
      .getOrganization()
      .then((saved) => {
        if (!mountedRef.current) {
          return;
        }
        if (seqRef.current === readSeq) {
          setOrganization(saved);
        }
        setIsLoading(false);
      })
      .catch(() => {
        if (!mountedRef.current) {
          return;
        }
        if (seqRef.current === readSeq) {
          setOrganization(null);
        }
        setIsLoading(false);
      });

    return () => {
      mountedRef.current = false;
    };
  }, [service]);

  const saveOrganization = useCallback(
    async (workspaceCode: string): Promise<OrganizationInfo> => {
      const opSeq = ++seqRef.current;
      const saved = await service.saveOrganization(workspaceCode);
      if (mountedRef.current && seqRef.current === opSeq) {
        setOrganization(saved);
        setIsLoading(false);
      }
      return saved;
    },
    [service],
  );

  const clearOrganization = useCallback(async (): Promise<void> => {
    const opSeq = ++seqRef.current;
    await service.clearOrganization();
    if (mountedRef.current && seqRef.current === opSeq) {
      setOrganization(null);
      setIsLoading(false);
    }
  }, [service]);

  const value = useMemo<OrgSetupContextValue>(
    () => ({
      managed: true,
      isLoading,
      organization,
      saveOrganization,
      clearOrganization,
    }),
    [isLoading, organization, saveOrganization, clearOrganization],
  );

  return <OrgSetupContext.Provider value={value}>{children}</OrgSetupContext.Provider>;
}

export function useOrgSetup(): OrgSetupContextValue {
  const ctx = useContext(OrgSetupContext);
  return ctx ?? UNMANAGED_ORG_SETUP_CONTEXT;
}
