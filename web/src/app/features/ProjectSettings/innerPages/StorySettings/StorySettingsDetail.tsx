import { ColorField, SelectField } from "@reearth/app/ui/fields";
import { Position } from "@reearth/services/gql";
import { useT } from "@reearth/services/i18n/hooks";
import { useCallback, useState } from "react";

import { SettingsFields, TitleWrapper } from "../common";

import { StorySettingsType } from ".";

type Props = {
  settingsItem: StorySettingsType;
  onUpdateStory: (settings: StorySettingsType) => void;
  readOnly?: boolean;
};

const StorySettingsDetail: React.FC<Props> = ({
  settingsItem,
  onUpdateStory,
  readOnly
}) => {
  const t = useT();

  const [localPanelPosition, setLocalPanelPosition] = useState<
    Position | undefined
  >(settingsItem.panelPosition);
  const [backgroundColor, setBackgroundColor] = useState<string | undefined>(
    settingsItem?.bgColor
  );
  const handleColorChange = useCallback(
    (bgColor?: string) => {
      onUpdateStory({
        bgColor
      });
      setBackgroundColor(bgColor);
    },
    [onUpdateStory]
  );

  const options = [
    {
      label: t("Left"),
      value: Position.Left
    },
    {
      label: t("Right"),
      value: Position.Right
    }
  ];

  const handlePositionChange = useCallback(
    (panelPosition?: Position) => {
      setLocalPanelPosition(panelPosition as Position);
      onUpdateStory({
        panelPosition
      });
    },
    [onUpdateStory]
  );

  return (
    <SettingsFields>
      <TitleWrapper size="body" weight="bold">
        {t("Story Panel settings")}
      </TitleWrapper>
      <SelectField
        title={t("Panel Position")}
        value={localPanelPosition}
        options={options}
        onChange={(value) => handlePositionChange(value as Position)}
        disabled={readOnly}
      />
      <ColorField
        title={t("Background Color")}
        value={backgroundColor}
        onChange={(value) => handleColorChange(value)}
        disabled={readOnly}
      />
    </SettingsFields>
  );
};

export default StorySettingsDetail;
