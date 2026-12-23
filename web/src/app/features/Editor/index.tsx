import styled from "@emotion/styled";
import { useWorkspaceRole } from "@reearth/app/hooks/useWorkspaceRole";
import { ReaderNotice } from "@reearth/app/ui/components";
import { useT } from "@reearth/services/i18n/hooks";
import { css } from "@reearth/services/theme/reearthTheme/common";
import { useAtom } from "jotai";
import { FC } from "react";

import CursorStatus from "../CursorStatus";
import Navbar, { Tab } from "../Navbar";

import { useWidgetsViewDevice, usePublishViewDevice } from "./atoms";
import useHooks from "./hooks";
import Map from "./Map";
import { MapPageProvider } from "./Map/context";
import AssetLayerCreator from "./Map/DataSourceLayerCreator/AssetLayerCreator";
import UrlLayerCreator from "./Map/DataSourceLayerCreator/UrlLayerCreator";
import ValueLayerCreator from "./Map/DataSourceLayerCreator/ValueLayerCreator";
import PlateauAssetLayerCreator from "./Map/PlateauAssetLayerCreator";
import SketchLayerCreator from "./Map/SketchLayerCreator";
import {
  showAssetLayerCreatorAtom,
  showCmsLayerCreatorAtom,
  showPlateauAssetLayerCreatorAtom,
  showSketchLayerCreatorAtom,
  showUrlLayerCreatorAtom,
  showValueLayerCreatorAtom
} from "./Map/state";
import Publish from "./Publish";
import { PublishPageProvider } from "./Publish/context";
import { EditorReadOnlyContext } from "./readOnly";
import Story from "./Story";
import { StoryPageProvider } from "./Story/context";
import EditorVisualizer from "./Visualizer";
import Widgets from "./Widgets";
import { WidgetsPageProvider } from "./Widgets/context";

type Props = {
  sceneId: string;
  tab: Tab;
  projectId?: string;
  workspaceId?: string;
};

const Editor: FC<Props> = ({ sceneId, projectId, workspaceId, tab }) => {
  const t = useT();
  const { isReader } = useWorkspaceRole(workspaceId);
  const {
    visualizerSize,
    isVisualizerResizing,
    selectedLayer,
    visualizerRef,
    storyPanelRef,
    activeSubProject,
    selectedStory,
    installableStoryBlocks,
    showWASEditor,
    selectedWidgetArea,
    handleStoryBlockMove,
    handleSketchTypeChange,
    handleSketchFeatureCreate,
    handleSketchFeatureUpdate,
    handleIsVisualizerUpdate,
    handleCoreLayerSelectFromMap,
    selectStoryPage,
    selectWidgetArea,
    handleLayerAdd,
    mapPageValue,
    storyPageValue,
    widgetsPageValue,
    publishPageValue,
    handleCoreAPIReady
  } = useHooks({ sceneId, tab, projectId });

  const [widgetsViewDevice] = useWidgetsViewDevice();
  const [publishViewDevice] = usePublishViewDevice();

  const [showSketchLayerCreator, setShowSketchLayerCreator] = useAtom(
    showSketchLayerCreatorAtom
  );
  const closeSketchLayerCreator = () => {
    setShowSketchLayerCreator(false);
  };

  const [showUrlLayerCreator, setShowUrlLayerCreator] = useAtom(
    showUrlLayerCreatorAtom
  );
  const closeUrlLayerCreator = () => {
    setShowUrlLayerCreator(false);
  };

  const [showAssetLayerCreator, setShowAssetLayerCreator] = useAtom(
    showAssetLayerCreatorAtom
  );
  const closeAssetLayerCreator = () => {
    setShowAssetLayerCreator(false);
  };

  const [showCmsLayerCreator, setShowCmsLayerCreator] = useAtom(
    showCmsLayerCreatorAtom
  );
  const closeCmsLayerCreator = () => {
    setShowCmsLayerCreator(false);
  };

  const [showValueLayerCreator, setShowValueLayerCreator] = useAtom(
    showValueLayerCreatorAtom
  );
  const closeValueLayerCreator = () => {
    setShowValueLayerCreator(false);
  };

  const [showPlateauAssetLayerCreator, setShowPlateauAssetLayerCreator] =
    useAtom(showPlateauAssetLayerCreatorAtom);
  const closePlateauAssetLayerCreator = () => {
    setShowPlateauAssetLayerCreator(false);
  };

  return (
    <EditorReadOnlyContext.Provider value={isReader}>
      <Wrapper data-testid="editor-wrapper">
        <Navbar
          sceneId={sceneId}
          projectId={projectId}
          workspaceId={workspaceId}
          currentTab={tab}
          data-testid="editor-navbar"
        />
        <Content data-testid="editor-content">
          <VisualizerArea
            style={{ ...visualizerSize }}
            data-testid="editor-visualizer-area"
          >
            <EditorVisualizer
              inEditor={tab !== "publish"}
              readOnly={isReader}
              forceDevice={
                tab === "widgets"
                  ? widgetsViewDevice
                  : tab === "publish"
                    ? publishViewDevice
                    : undefined
              }
              selectedLayer={selectedLayer}
              visualizerRef={visualizerRef}
              storyPanelRef={storyPanelRef}
              isVisualizerResizing={isVisualizerResizing}
              sceneId={sceneId}
              showStoryPanel={activeSubProject?.type === "story"}
              selectedStory={selectedStory}
              installableStoryBlocks={installableStoryBlocks}
              widgetAlignEditorActivated={showWASEditor}
              selectedWidgetArea={selectedWidgetArea}
              onStoryBlockMove={handleStoryBlockMove}
              onSketchTypeChange={handleSketchTypeChange}
              onSketchFeatureCreate={handleSketchFeatureCreate}
              onSketchFeatureUpdate={handleSketchFeatureUpdate}
              onVisualizerReady={handleIsVisualizerUpdate}
              onCoreLayerSelect={handleCoreLayerSelectFromMap}
              onCoreAPIReady={handleCoreAPIReady}
              setSelectedStoryPageId={selectStoryPage}
              selectWidgetArea={selectWidgetArea}
              data-testid="editor-visualizer"
            />
            {isReader && (
              <ReaderNoticeOverlay>
                <ReaderNotice
                  message={t(
                    "You're a Reader in this workspace. You can view this project but not edit it. Ask an Owner or Admin if you need to."
                  )}
                  data-testid="editor-reader-notice"
                />
              </ReaderNoticeOverlay>
            )}
          </VisualizerArea>
          <Workbench data-testid="editor-workbench">
            {tab === "map" && (
              <MapPageProvider value={mapPageValue}>
                <Map />
              </MapPageProvider>
            )}
            {tab === "story" && (
              <StoryPageProvider value={storyPageValue}>
                <Story />
              </StoryPageProvider>
            )}
            {tab === "widgets" && (
              <WidgetsPageProvider value={widgetsPageValue}>
                <Widgets />
              </WidgetsPageProvider>
            )}
            {tab === "publish" && (
              <PublishPageProvider value={publishPageValue}>
                <Publish />
              </PublishPageProvider>
            )}
          </Workbench>
        </Content>
        {/* Layer creators open only from controls disabled for Readers; the
            isReader checks also cover state left over from another scene. */}
        {!isReader && showUrlLayerCreator && (
          <UrlLayerCreator
            sceneId={sceneId}
            onClose={closeUrlLayerCreator}
            onSubmit={handleLayerAdd}
          />
        )}
        {!isReader && showAssetLayerCreator && (
          <AssetLayerCreator
            sceneId={sceneId}
            origin="visualizer"
            onClose={closeAssetLayerCreator}
            onSubmit={handleLayerAdd}
          />
        )}
        {!isReader && showCmsLayerCreator && (
          <AssetLayerCreator
            sceneId={sceneId}
            origin="cms"
            onClose={closeCmsLayerCreator}
            onSubmit={handleLayerAdd}
          />
        )}
        {!isReader && showValueLayerCreator && (
          <ValueLayerCreator
            sceneId={sceneId}
            onClose={closeValueLayerCreator}
            onSubmit={handleLayerAdd}
          />
        )}
        {!isReader && showSketchLayerCreator && (
          <SketchLayerCreator
            onSubmit={handleLayerAdd}
            sceneId={sceneId}
            onClose={closeSketchLayerCreator}
            data-testid="editor-sketch-layer-creator"
          />
        )}
        {!isReader && showPlateauAssetLayerCreator && (
          <PlateauAssetLayerCreator
            sceneId={sceneId}
            onClose={closePlateauAssetLayerCreator}
            onLayerAdd={handleLayerAdd}
            data-testid="editor-plateau-asset-layer-creator"
          />
        )}
        <CursorStatus data-testid="editor-cursor-status" />
      </Wrapper>
    </EditorReadOnlyContext.Provider>
  );
};

export default Editor;

const Wrapper = styled("div")(({ theme }) => ({
  display: css.display.flex,
  flexDirection: css.flexDirection.column,
  height: "100vh",
  width: "100vw",
  color: theme.content.main
}));

const Content = styled("div")(() => ({
  position: css.position.relative,
  flexGrow: 1,
  height: 0
}));

const Workbench = styled("div")(() => ({
  position: css.position.absolute,
  width: "100%",
  height: "100%",
  pointerEvents: css.pointerEvents.none
}));

const VisualizerArea = styled("div")(({ theme }) => ({
  position: css.position.absolute,
  borderRadius: theme.radius.small,
  overflow: css.overflow.hidden
}));

// Sits over the top centre of the viewport. Only the notice box itself takes
// pointer events, so the map stays interactive around it.
const ReaderNoticeOverlay = styled("div")(({ theme }) => ({
  position: css.position.absolute,
  top: theme.spacing.normal,
  left: "50%",
  transform: "translateX(-50%)",
  maxWidth: "calc(100% - 24px)",
  zIndex: 1,
  pointerEvents: css.pointerEvents.none,
  "& > *": {
    pointerEvents: css.pointerEvents.auto
  }
}));
