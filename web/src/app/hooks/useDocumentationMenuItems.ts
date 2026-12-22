import { config } from "@reearth/services/config";
import { useLang, useT } from "@reearth/services/i18n/hooks";
import { useMemo } from "react";

import { PopupMenuItem } from "../lib/reearth-ui";

const DOCUMENTATION_URL = {
  ja: "https://eukarya.notion.site/Visualizer-1a816e0fb16580bda8b2c2699f80399c",
  en: "https://eukarya.notion.site/Visualizer-User-manual-1a816e0fb16580e3a26ac6e35f23a166"
};

// Items of the "Documentation & Legal" submenu, shared by the dashboard
// sidebar and the editor's logo menu. Cookie Policy is shown only when
// REEARTH_COOKIE_POLICY_URL (cookiePolicyUrl) is set for the deployment.
export const useDocumentationMenuItems = (): PopupMenuItem[] => {
  const t = useT();
  const lang = useLang();
  const cookiePolicyUrl = config()?.cookiePolicyUrl;

  return useMemo(() => {
    const items: PopupMenuItem[] = [
      {
        id: "documentation",
        dataTestid: "documentation",
        title: t("Documentation"),
        icon: "arrowExternalLink",
        iconPosition: "right",
        // Rendered as an anchor so the link can be copied or opened from
        // the browser's context menu.
        path: lang === "ja" ? DOCUMENTATION_URL.ja : DOCUMENTATION_URL.en,
        external: true
      }
    ];

    if (cookiePolicyUrl) {
      items.push({
        id: "cookiePolicy",
        dataTestid: "cookie-policy",
        title: t("Cookie Policy"),
        icon: "arrowExternalLink",
        iconPosition: "right",
        path: cookiePolicyUrl,
        external: true
      });
    }

    return items;
  }, [t, lang, cookiePolicyUrl]);
};
