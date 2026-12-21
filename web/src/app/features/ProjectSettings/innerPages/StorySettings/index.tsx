import type { Position, Story } from "@reearth/services/api/storytelling";

import { InnerPage, SettingsWrapper, ArchivedSettingNotice } from "../common";

import StorySettingsDetail from "./StorySettingsDetail";

export type StorySettingsType = {
  panelPosition?: Position;
  bgColor?: string;
};

type Props = {
  currentStory: Story;
  isArchived: boolean;
  onUpdateStory: (settings: StorySettingsType) => void;
  readOnly?: boolean;
};

const StorySettings: React.FC<Props> = ({
  currentStory,
  isArchived,
  onUpdateStory,
  readOnly
}) => {
  return (
    <InnerPage wide>
      <SettingsWrapper>
        {isArchived ? (
          <ArchivedSettingNotice />
        ) : (
          <StorySettingsDetail
            key={currentStory.id}
            settingsItem={{
              panelPosition: currentStory.panelPosition,
              bgColor: currentStory.bgColor
            }}
            onUpdateStory={onUpdateStory}
            readOnly={readOnly}
          />
        )}
      </SettingsWrapper>
    </InnerPage>
  );
};

export default StorySettings;
