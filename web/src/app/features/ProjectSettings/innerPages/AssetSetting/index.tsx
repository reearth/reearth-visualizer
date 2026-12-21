import AssetsManager from "@reearth/app/features/AssetsManager";
import { ReaderNotice } from "@reearth/app/ui/components";
import { ManagerLayout } from "@reearth/app/ui/components/ManagerBase";
import { useT } from "@reearth/services/i18n/hooks";
import { FC, useCallback, useState } from "react";

const ASSETS_LAYOUT_STORAGE_KEY = `reearth-visualizer-project-assets-layout`;

type Props = {
  workspaceId?: string;
  projectId?: string;
  /** Readers can browse and select assets but not upload or delete them. */
  readOnly?: boolean;
};

const Assets: FC<Props> = ({ workspaceId, projectId, readOnly }) => {
  const t = useT();
  const [layout, setLayout] = useState(
    ["grid", "list"].includes(
      localStorage.getItem(ASSETS_LAYOUT_STORAGE_KEY) ?? ""
    )
      ? (localStorage.getItem(ASSETS_LAYOUT_STORAGE_KEY) as ManagerLayout)
      : "grid"
  );

  const handleLayoutChange = useCallback((newLayout?: ManagerLayout) => {
    if (!newLayout) return;
    localStorage.setItem(ASSETS_LAYOUT_STORAGE_KEY, newLayout);
    setLayout(newLayout);
  }, []);

  return (
    <AssetsManager
      workspaceId={workspaceId}
      projectId={projectId}
      size="large"
      layout={layout}
      onLayoutChange={handleLayoutChange}
      readOnlyReason={
        readOnly
          ? t("Readers can't upload assets. Ask an Owner or Admin.")
          : undefined
      }
      notice={
        readOnly && (
          <ReaderNotice
            message={t(
              "You're a Reader in this workspace. You can view these assets but not upload or delete them. Ask an Owner or Admin if you need to."
            )}
            data-testid="project-assets-reader-notice"
          />
        )
      }
    />
  );
};

export default Assets;
