package app

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"runtime/debug"
	"strings"
	"time"

	"github.com/labstack/echo/v4"
	accountsID "github.com/reearth/reearth-accounts/server/pkg/id"
	accountsUser "github.com/reearth/reearth-accounts/server/pkg/user"
	"github.com/reearth/reearth/server/internal/adapter"
	adpaccounts "github.com/reearth/reearth/server/internal/adapter/accounts"
	"github.com/reearth/reearth/server/internal/adapter/gql"
	"github.com/reearth/reearth/server/internal/adapter/gql/gqlmodel"
	"github.com/reearth/reearth/server/internal/usecase"
	"github.com/reearth/reearth/server/internal/usecase/interactor"
	"github.com/reearth/reearth/server/internal/usecase/interfaces"
	"github.com/reearth/reearth/server/pkg/apperr"
	"github.com/reearth/reearth/server/pkg/id"
	"github.com/reearth/reearth/server/pkg/project"
	"github.com/reearth/reearth/server/pkg/visualizer"
	"github.com/reearth/reearthx/log"
)

// CloudEventData represents the data inside a notification
type CloudEventData struct {
	Bucket      string `json:"bucket"`
	Name        string `json:"name"`
	ContentType string `json:"contentType"`
	Size        string `json:"size"`
	TimeCreated string `json:"timeCreated"`
}

// Notification represents either a direct cloud function notification or a Pub/Sub message
type Notification struct {
	// For direct CloudEvent notifications
	EventType      string         `json:"event_type"`
	CloudEventData CloudEventData `json:"cloud_event_data"`

	// For Pub/Sub push notifications
	Message *struct {
		Data        string            `json:"data"`
		Attributes  map[string]string `json:"attributes"`
		MessageID   string            `json:"messageId"`
		PublishTime string            `json:"publishTime"`
	} `json:"message,omitempty"`
	Subscription string `json:"subscription,omitempty"`
}

func ParseNotification(c echo.Context) (Notification, error) {
	var n Notification

	bodyBytes, err := io.ReadAll(c.Request().Body)
	if err != nil {
		return n, echo.NewHTTPError(http.StatusBadRequest, "failed to read body")
	}

	// Dump the raw POST body
	log.Infof("[ParseNotification] Raw POST body: %s", string(bodyBytes))

	c.Request().Body = io.NopCloser(bytes.NewBuffer(bodyBytes))

	log.Debugfc(c.Request().Context(), "ParseNotification body: %s", string(bodyBytes))

	if err := json.Unmarshal(bodyBytes, &n); err != nil {
		return n, echo.NewHTTPError(
			http.StatusBadRequest,
			fmt.Sprintf("invalid JSON: %v; body=%s", err, string(bodyBytes)),
		)
	}

	// If this is a Pub/Sub message, decode the base64 data and parse StorageObjectData
	if n.Message != nil && n.Message.Data != "" {
		log.Infof("[ParseNotification] Detected Pub/Sub message format")
		decodedData, err := base64.StdEncoding.DecodeString(n.Message.Data)
		if err != nil {
			return n, echo.NewHTTPError(http.StatusBadRequest, fmt.Sprintf("failed to decode base64 data: %v", err))
		}

		log.Infof("[ParseNotification] Decoded Pub/Sub data: %s", string(decodedData))

		var storageData CloudEventData
		if err := json.Unmarshal(decodedData, &storageData); err != nil {
			return n, echo.NewHTTPError(http.StatusBadRequest, fmt.Sprintf("failed to parse storage data: %v", err))
		}

		// Set the CloudEventData from the Pub/Sub message
		n.CloudEventData = storageData
		n.EventType = "pubsub"
	} else {
		log.Infof("[ParseNotification] Detected direct CloudEvent format")
	}

	log.Infof("[ParseNotification] Parsed notification - EventType: %s, FileName: %s, Bucket: %s",
		n.EventType, n.CloudEventData.Name, n.CloudEventData.Bucket)

	return n, nil
}

func GenFileName(workspaceID accountsID.WorkspaceID, projectID id.ProjectID, userID accountsID.UserID) string {
	return fmt.Sprintf("%s-%s-%s.zip", workspaceID.String(), projectID.String(), userID.String())
}

func SplitFilename(objectPath string) (string, *accountsID.WorkspaceID, *id.ProjectID, *accountsID.UserID, error) {

	base := filepath.Base(objectPath)

	filename := strings.TrimSuffix(base, filepath.Ext(base))
	parts := strings.SplitN(filename, "-", 3)
	if len(parts) != 3 {
		return base, nil, nil, nil, fmt.Errorf("invalid file name format: %s", filename)
	}

	workspaceID := parts[0]
	wid, err := accountsID.WorkspaceIDFrom(workspaceID)
	if err != nil {
		return base, nil, nil, nil, fmt.Errorf("invalid workspace id: %v", err)
	}

	projectID := parts[1]
	pid, err := id.ProjectIDFrom(projectID)
	if err != nil {
		return base, nil, nil, nil, fmt.Errorf("invalid project id: %v", err)
	}

	userID := parts[2]
	uid, err := accountsID.UserIDFrom(userID)
	if err != nil {
		return base, nil, nil, nil, fmt.Errorf("invalid user id: %v", err)
	}
	return base, &wid, &pid, &uid, nil
}

type ImportIdentity interface {
	// Resolve fails for an unknown user, as the database path does, and also for a
	// deactivated user, whom the database path returns.
	Resolve(ctx context.Context, uid accountsID.UserID) (*adpaccounts.Identity, error)
}

func importUserAndOperator(ctx context.Context, cfg *ServerConfig, uid accountsID.UserID) (*accountsUser.User, *usecase.Operator, error) {
	if cfg.ImportIdentity != nil {
		identity, err := cfg.ImportIdentity.Resolve(ctx, uid)
		if err != nil {
			log.Errorfc(ctx, "import project Resolve err: %v", err)
			return nil, nil, echo.NewHTTPError(http.StatusServiceUnavailable, "accounts unavailable").SetInternal(err)
		}
		op, err := operatorFor(ctx, cfg, identity.User.ID(), identity.Workspaces)
		if err != nil {
			log.Errorfc(ctx, "import project operatorFor err: %v", err)
			return nil, nil, err
		}
		return identity.User, op, nil
	}

	u, err := cfg.AccountRepos.User.FindByID(ctx, uid)
	if err != nil {
		log.Errorf("import project FindByID err: %v", err)
		return nil, nil, err
	}
	if u == nil {
		return nil, nil, nil
	}
	op, err := generateOperator(ctx, cfg, u)
	if err != nil {
		log.Errorf("import project generateOperator err: %v", err)
		return nil, nil, err
	}
	return u, op, nil
}

type WrappedHandler func(echo.Context, context.Context, *interfaces.Container, *usecase.Operator) (interface{}, error)

func SecurityHandler(cfg *ServerConfig, enableDataLoaders bool) func(WrappedHandler) echo.HandlerFunc {
	return func(handler WrappedHandler) echo.HandlerFunc {
		return func(c echo.Context) error {
			req := c.Request()
			ctx := req.Context()

			uc := adapter.Usecases(ctx)
			ctx = gql.AttachUsecases(ctx, uc, cfg.AccountsAPIClient, enableDataLoaders)

			c.SetRequest(req.WithContext(ctx))

			// Since access from the storage trigger does not include an Auth token,
			// we supplement the operator.
			if req.Method == "POST" && (req.URL.Path == "/api/import-project" || req.URL.Path == "/api/storage-event") {
				// This request has no user auth token at all -- verify it actually came from
				// the configured Pub/Sub push subscription / Cloud Function before trusting
				// anything in the body, which is otherwise fully caller-controlled (SEC-02).
				if err := verifyPushRequestToken(ctx, cfg, req); err != nil {
					log.Errorf("%s push token verification err: %v", req.URL.Path, err)
					return echo.NewHTTPError(http.StatusUnauthorized, "unauthorized")
				}

				n, err := ParseNotification(c)
				if err != nil {
					log.Errorf("import project ParseNotification err: %v", err)
					return err
				}
				fmt.Println("[Import Project] recv notification file_name: ", n.CloudEventData.Name)
				_, _, _, userID, err := SplitFilename(n.CloudEventData.Name)
				if err != nil {
					log.Errorf("import project SplitFilename err: %v", err)
					return err
				}
				u, op, err := importUserAndOperator(ctx, cfg, *userID)
				if err != nil {
					return err
				}
				if u != nil {
					ctx = adapter.AttachUser(ctx, u)
					ctx = adapter.AttachOperator(ctx, op)

					// Rebuild the usecase container now that the operator is known, so it's
					// actually filtered to this operator's own workspaces. uc above was
					// captured before the operator existed, so it was unconditionally
					// unfiltered -- same root cause as SEC-01, just at this call site.
					rebuilt := BuildUsecases(ctx, cfg.Repos, cfg.Gateways, cfg.AccountRepos, cfg.AccountGateways, interactor.ContainerConfig{
						SignupSecret:    cfg.Config.SignupSecret,
						AuthSrvUIDomain: cfg.Config.Host_Web,
					})
					uc = &rebuilt
				}
			}

			op := adapter.Operator(ctx)
			ctx = adapter.AttachCurrentHost(ctx, cfg.Config.Host)

			res, err := handler(c, ctx, uc, op)
			if err != nil {
				if he, ok := err.(*echo.HTTPError); ok {
					// A 4xx means the request was bad, not the server. Keep it
					// out of the ERROR-based alerting.
					if he.Code < http.StatusInternalServerError {
						log.Warnfc(ctx, "upload handler rejected request: %v", err)
					} else {
						log.Errorfc(ctx, "upload handler err: %v", err)
					}
					return he
				}
				if apperr.Expected(err) {
					log.Warnfc(ctx, "upload handler rejected request: %v", err)
				} else {
					log.Errorfc(ctx, "upload handler err: %v", err)
				}
				return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
			}

			return c.JSON(http.StatusOK, res)
		}
	}
}

func CreateTemporaryProject(ctx context.Context, usecases *interfaces.Container, op *usecase.Operator, workspaceID accountsID.WorkspaceID) (*project.Project, error) {

	visibility := string(project.VisibilityPublic)
	coreSupport := true
	isDeleted := true
	unknown := "It's importing now..."
	importResultLog := map[string]any{}
	importResultLog["message"] = "import start..."
	prj, err := usecases.Project.Create(ctx, interfaces.CreateProjectParam{
		WorkspaceID:     workspaceID,
		Visualizer:      visualizer.VisualizerCesium,
		Name:            &unknown,
		Description:     &unknown,
		CoreSupport:     &coreSupport,
		Visibility:      &visibility,
		ImportStatus:    project.ProjectImportStatusUploading, // UPLOADING
		ImportResultLog: &importResultLog,
		IsDeleted:       &isDeleted,
	},
		op,
	)
	if err != nil {
		errMsg := fmt.Sprintf("Failed to create project: %v", err)
		return nil, echo.NewHTTPError(http.StatusBadRequest, errMsg)
	}

	log.Infof("[Import] creating temporary project id: %s", prj.ID().String())
	return prj, nil

}

// updateImportStatusWriteTimeout bounds the status write below,
// independent of whatever deadline ctx itself carries. This write is often
// triggered by ctx already being canceled or expired (e.g. REL-03's worker
// timeout) -- reusing that same context would make the write fail
// immediately, silently losing the very status it's trying to record. 10s
// is not a measured figure: this is a single Mongo write, not the whole
// import pipeline (which observed a 1-14s range end to end in production),
// so this is a deliberately generous multiple of a healthy single write,
// not a tight bound.
const updateImportStatusWriteTimeout = 10 * time.Second

func UpdateImportStatus(
	ctx context.Context,
	usecases *interfaces.Container,
	op *usecase.Operator,
	pid id.ProjectID,
	status project.ProjectImportStatus,
	message string,
	result map[string]any,
) {
	if project.ProjectImportStatusFailed == status {
		log.Errorf("[Import Error] %s", message)
	}
	writeImportStatus(ctx, usecases, op, pid, status, message, result)
}

// writeImportStatus records the import status without logging a failed
// status at ERROR. Use it directly when the failure was the client's fault
// and the caller has already logged it at a lower level.
func writeImportStatus(
	ctx context.Context,
	usecases *interfaces.Container,
	op *usecase.Operator,
	pid id.ProjectID,
	status project.ProjectImportStatus,
	message string,
	result map[string]any,
) {
	importResultLog := map[string]any{}
	importResultLog["message"] = message
	importResultLog["result"] = result
	writeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), updateImportStatusWriteTimeout)
	defer cancel()
	_, err := usecases.Project.UpdateImportStatus(writeCtx, pid, status, &importResultLog, op)
	if err != nil {
		// This write is the only thing that moves the project out of its prior
		// status (e.g. UPLOADING). If it fails while recording a terminal status,
		// the project can stay stuck there after its upload is cleaned up, so log
		// at ERROR with the ids to make that rare condition diagnosable.
		log.Errorfc(ctx, "[Import] failed to update import status for %s to %s: %v", pid, status, err)
	}
}

// legacyTileTypeToAssetID maps legacy tile types to their cesium_ion asset IDs,
// matching the DB migration (260525120000).
var legacyTileTypeToAssetID = map[string]string{
	"default":       "2",
	"default_label": "3",
	"default_road":  "4",
	"black_marble":  "3812",
}

func migrateLegacyTileTypes(data *[]byte) error {
	var d map[string]any
	if err := json.Unmarshal(*data, &d); err != nil {
		return err
	}

	scene, ok := d["scene"].(map[string]any)
	if !ok {
		return nil
	}
	property, ok := scene["property"].(map[string]any)
	if !ok {
		return nil
	}
	tiles, ok := property["tiles"].([]any)
	if !ok {
		return nil
	}

	for _, t := range tiles {
		tile, ok := t.(map[string]any)
		if !ok {
			continue
		}
		// tile_type is stored as {"type": "string", "value": "<tile_type>"}
		tileTypeObj, ok := tile["tile_type"].(map[string]any)
		if !ok {
			continue
		}
		tileType, ok := tileTypeObj["value"].(string)
		if !ok {
			continue
		}
		assetID, exists := legacyTileTypeToAssetID[tileType]
		if !exists {
			continue
		}
		log.Infof("[Import] migrating legacy tile_type %q -> cesium_ion (asset_id=%s)", tileType, assetID)
		tileTypeObj["value"] = "cesium_ion"
		tile["cesium_ion_asset_id"] = map[string]any{
			"type":  "string",
			"value": assetID,
		}
	}

	b, err := json.Marshal(d)
	if err != nil {
		return err
	}
	*data = b
	return nil
}

func ImportProject(
	ctx context.Context,
	usecases *interfaces.Container,
	op *usecase.Operator,
	wsId accountsID.WorkspaceID,
	pid id.ProjectID,
	importData *[]byte,
	assetsZip map[string]*zip.File,
	pluginsZip map[string]*zip.File,
	result map[string]any,
	version *string,
) (ok bool) {
	defer func() {
		if r := recover(); r != nil {
			errMsg := fmt.Sprintf("panic during import: %v", r)
			log.Errorf("[Import] %s (project %s)\n%s", errMsg, pid.String(), debug.Stack())
			UpdateImportStatus(ctx, usecases, op, pid, project.ProjectImportStatusFailed, errMsg, result)
			ok = false
		}
	}()

	if err := migrateLegacyTileTypes(importData); err != nil {
		log.Warnf("[Import] failed to migrate legacy tile types: %v", err)
	}

	// project ----------
	newProject, err := usecases.Project.ImportProjectData(ctx, wsId.String(), pid.Ref().StringRef(), importData, op)
	if err != nil {
		errMsg := fmt.Sprintf("fail Import ProjectData: %v", err)
		UpdateImportStatus(ctx, usecases, op, pid, project.ProjectImportStatusFailed, errMsg, result)
		return false
	}
	result["project"] = gqlmodel.ToProject(newProject)
	log.Infof("[Import] imported Project data")

	// asset ----------
	importData, asset, err := usecases.Asset.ImportAssetFiles(ctx, assetsZip, importData, newProject, op)
	if err != nil {
		errMsg := fmt.Sprintf("fail Import AssetFiles: %v", err)
		UpdateImportStatus(ctx, usecases, op, pid, project.ProjectImportStatusFailed, errMsg, result)
		return false
	}
	result["asset"] = asset
	log.Infof("[Import] imported asset files")

	newScene, err := usecases.Scene.Create(ctx, newProject.ID(), false, op)
	if err != nil {
		errMsg := fmt.Sprintf("fail Create Scene: %v", err)
		UpdateImportStatus(ctx, usecases, op, pid, project.ProjectImportStatusFailed, errMsg, result)
		return false
	}
	log.Infof("[Import] creating temporary scene id: %s", newScene.ID().String())

	oldSceneID, err := replaceOldSceneID(importData, newScene)
	if err != nil {
		errMsg := fmt.Sprintf("fail Get OldSceneID: %v", err)
		UpdateImportStatus(ctx, usecases, op, pid, project.ProjectImportStatusFailed, errMsg, result)
		return false
	}

	// plugins/schemas ----------
	plugins, err := usecases.Plugin.ImportPlugins(ctx, pluginsZip, oldSceneID, newScene, importData)
	if err != nil {
		errMsg := fmt.Sprintf("fail ImportPlugins: %v", err)
		UpdateImportStatus(ctx, usecases, op, pid, project.ProjectImportStatusFailed, errMsg, result)
		return false
	}
	result["plugins"] = plugins
	log.Infof("[Import] imported plugins")

	// scene ----------
	newScene, err = usecases.Scene.ImportSceneData(ctx, newScene, importData)
	if err != nil {
		errMsg := fmt.Sprintf("fail sceneJSON ImportSceneData: %v", err)
		UpdateImportStatus(ctx, usecases, op, pid, project.ProjectImportStatusFailed, errMsg, result)
		return false
	}
	result["scene"] = gqlmodel.ToScene(newScene)
	log.Infof("[Import] imported Scene data")

	// style ----------
	styles, err := usecases.Style.ImportStyles(ctx, newScene.ID(), importData)
	if err != nil {
		errMsg := fmt.Sprintf("Error] fail sceneJSON ImportStyles: %v", err)
		UpdateImportStatus(ctx, usecases, op, pid, project.ProjectImportStatusFailed, errMsg, result)
		return false
	}
	result["styles"] = styles
	log.Infof("[Import] imported Layerstyles data")

	// NLSLayer ----------
	layers, err := usecases.NLSLayer.ImportNLSLayers(ctx, newScene.ID(), importData)
	if err != nil {
		errMsg := fmt.Sprintf("fail sceneJSON ImportNLSLayers: %v", err)
		UpdateImportStatus(ctx, usecases, op, pid, project.ProjectImportStatusFailed, errMsg, result)
		return false
	}
	result["layers"] = layers
	log.Infof("[Import] imported NLSLayers data")

	// story ----------
	story, err := usecases.StoryTelling.ImportStory(ctx, newScene.ID(), importData)
	if err != nil {
		errMsg := fmt.Sprintf("fail sceneJSON ImportStory: %v", err)
		UpdateImportStatus(ctx, usecases, op, pid, project.ProjectImportStatusFailed, errMsg, result)
		return false
	}
	result["story"] = story
	log.Infof("[Import] imported Story data")

	msg := fmt.Sprintf("[Import Completed] Imported project: %s into workspace: %s", pid.String(), wsId)
	UpdateImportStatus(ctx, usecases, op, pid, project.ProjectImportStatusSuccess, msg, result) // SUCCESS
	return true

}
