import { TabItem, Tabs } from "@reearth/app/lib/reearth-ui";
import { Extension } from "@reearth/services/config/extensions";
import { ScenePlugin } from "@reearth/services/gql";
import { useT, useLang } from "@reearth/services/i18n/hooks";
import { styled } from "@reearth/services/theme";
import { useMemo } from "react";

import { InnerPage, ArchivedSettingNotice } from "../common";

import useHooks from "./hooks";
import PluginInstall from "./PluginInstall";

export type PluginTabs = "Marketplace" | "Public" | "Personal";

type Props = {
  sceneId?: string;
  isArchived: boolean;
  accessToken?: string;
  plugins?: ScenePlugin[];
  extensions?: {
    library: Extension<"plugin-library">[] | undefined;
    installed: Extension<"plugin-installed">[] | undefined;
  };
  /** Readers only see the installed list; they cannot install or uninstall. */
  readOnly?: boolean;
};

const PluginSettings: React.FC<Props> = ({
  sceneId,
  isArchived,
  accessToken,
  plugins,
  extensions,
  readOnly
}) => {
  const t = useT();
  const currentLang = useLang();

  const {
    personalPlugins,
    marketplacePlugins,
    handleInstallPluginByMarketplace,
    handleInstallPluginFromPublicRepo,
    handleInstallPluginFromFile,
    handleUninstallPlugin
  } = useHooks({ sceneId, plugins });

  const tabItems: TabItem[] = useMemo(() => {
    const items: TabItem[] = [
      {
        id: "Marketplace",
        name: t("Plugin Marketplace"),
        children: (
          <>
            {accessToken &&
              extensions?.library?.map((ext) => (
                <ext.component
                  key={ext.id}
                  theme={"dark"}
                  version={"visualizer"}
                  lang={currentLang}
                  accessToken={accessToken}
                  installedPlugins={marketplacePlugins}
                  onInstall={handleInstallPluginByMarketplace}
                  onUninstall={handleUninstallPlugin}
                />
              ))}
          </>
        )
      },
      {
        id: "Public",
        name: t("Public Installed"),
        children: (
          <>
            {accessToken &&
              extensions?.installed?.map((ext) => (
                <ext.component
                  key={ext.id}
                  theme={"dark"}
                  lang={currentLang}
                  accessToken={accessToken}
                  installedPlugins={marketplacePlugins}
                  onInstall={handleInstallPluginByMarketplace}
                  onUninstall={handleUninstallPlugin}
                />
              ))}
          </>
        )
      },
      {
        id: "Personal",
        name: t("Personal Installed"),
        children: (
          <PluginInstall
            installedPlugins={personalPlugins}
            installFromPublicRepo={handleInstallPluginFromPublicRepo}
            installByUploadingZipFile={handleInstallPluginFromFile}
            uninstallPlugin={handleUninstallPlugin}
            readOnly={readOnly}
          />
        )
      }
    ];
    // The marketplace tabs are extension UIs whose install and uninstall
    // buttons can't be disabled from here, so Readers get only the list.
    return readOnly ? items.filter((item) => item.id === "Personal") : items;
  }, [
    accessToken,
    extensions,
    currentLang,
    marketplacePlugins,
    personalPlugins,
    t,
    handleInstallPluginByMarketplace,
    handleInstallPluginFromPublicRepo,
    handleInstallPluginFromFile,
    handleUninstallPlugin,
    readOnly
  ]);

  return (
    <InnerPage wide transparent>
      {!isArchived ? (
        <Wrapper>
          {/* Tabs keeps its selection across tab changes; remount it when
              read-only flips so a removed tab is never left selected. */}
          <Tabs
            key={readOnly ? "read-only" : "editable"}
            tabStyle="separated"
            tabs={tabItems}
            background="transparent"
          />
        </Wrapper>
      ) : (
        <ArchivedSettingNotice />
      )}
    </InnerPage>
  );
};

export default PluginSettings;

const Wrapper = styled("div")(({ theme }) => ({
  width: "100%",
  padding: `${theme.spacing.largest}px 0`
}));
