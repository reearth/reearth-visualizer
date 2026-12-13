package interactor

import (
	"context"
	"errors"

	"github.com/reearth/reearth/server/internal/usecase"
	"github.com/reearth/reearth/server/internal/usecase/interfaces"
	"github.com/reearth/reearth/server/internal/usecase/repo"
	"github.com/reearth/reearth/server/pkg/id"
	"github.com/reearth/reearth/server/pkg/property"
	"github.com/reearth/reearth/server/pkg/scene"
	"github.com/reearth/reearth/server/pkg/scene/sceneops"
	"github.com/reearth/reearthx/rerror"
)

func (i *Scene) InstallPlugin(ctx context.Context, sid id.SceneID, pid id.PluginID, operator *usecase.Operator) (*scene.Scene, *id.PropertyID, error) {
	precheck, err := i.sceneRepo.FindByID(ctx, sid)
	if err != nil {
		return nil, nil, err
	}
	if err := i.CanWriteWorkspace(precheck.Workspace(), operator); err != nil {
		return nil, nil, err
	}
	if precheck.Plugins().HasPlugin(pid) {
		return nil, nil, interfaces.ErrPluginAlreadyInstalled
	}

	plugin, err := i.pluginCommon().GetOrDownloadPlugin(ctx, pid)
	if err != nil {
		if errors.Is(err, rerror.ErrNotFound) {
			return nil, nil, ErrPluginNotFound
		}
		return nil, nil, err
	}
	if plugin == nil {
		return nil, nil, ErrPluginNotFound
	}
	if psid := plugin.ID().Scene(); psid != nil && *psid != sid {
		return nil, nil, ErrPluginNotFound
	}

	var s *scene.Scene
	var p *property.Property
	err = runWithTxRetry(ctx, i.transaction, txMaxRetries, func(txCtx context.Context) error {
		var err error
		s, err = i.sceneRepo.FindByID(txCtx, sid)
		if err != nil {
			return err
		}
		if err := i.CanWriteWorkspace(s.Workspace(), operator); err != nil {
			return err
		}
		if s.Plugins().HasPlugin(pid) {
			return interfaces.ErrPluginAlreadyInstalled
		}

		p = nil
		if schema := plugin.Schema(); schema != nil {
			p, err = property.New().NewID().Schema(*schema).Scene(sid).Build()
			if err != nil {
				return err
			}
		}

		if !s.Plugins().Add(scene.NewPlugin(pid, p.IDRef())) {
			return interfaces.ErrPluginAlreadyInstalled
		}

		if p != nil {
			if err := i.propertyRepo.Save(txCtx, p); err != nil {
				return err
			}
		}

		if err := i.sceneRepo.Save(txCtx, s); err != nil {
			return err
		}

		return updateProjectUpdatedAtByID(txCtx, s.Project(), i.projectRepo)
	})
	if err != nil {
		return nil, nil, err
	}

	return s, p.IDRef(), nil
}

func (i *Scene) UninstallPlugin(ctx context.Context, sid id.SceneID, pid id.PluginID, operator *usecase.Operator) (_ *scene.Scene, err error) {
	if pid.System() {
		return nil, rerror.ErrNotFound
	}

	tx, err := i.transaction.Begin(ctx)
	if err != nil {
		return
	}

	ctx = tx.Context()
	defer func() {
		if err2 := tx.End(ctx); err == nil && err2 != nil {
			err = err2
		}
	}()

	scene, err := i.sceneRepo.FindByID(ctx, sid)
	if err != nil {
		return nil, err
	}
	if err := i.CanWriteWorkspace(scene.Workspace(), operator); err != nil {
		return nil, err
	}

	pl, err := i.pluginRepo.FindByID(ctx, pid)
	if err != nil {
		if errors.Is(err, rerror.ErrNotFound) {
			return nil, ErrPluginNotFound
		}
		return nil, err
	}

	ps := scene.Plugins()
	if !ps.Has(pid) {
		return nil, interfaces.ErrPluginNotInstalled
	}

	removedProperties := []id.PropertyID{}

	// remove plugin
	if p := ps.Property(pid); p != nil {
		removedProperties = append(removedProperties, *p)
	}
	ps.Remove(pid)

	// remove widgets
	removedProperties = append(removedProperties, scene.Widgets().RemoveAllByPlugin(pid, nil)...)

	if len(removedProperties) > 0 {
		if err := i.propertyRepo.RemoveAll(ctx, removedProperties); err != nil {
			return nil, err
		}
	}

	if err := i.sceneRepo.Save(ctx, scene); err != nil {
		return nil, err
	}

	if err := updateProjectUpdatedAtByID(ctx, scene.Project(), i.projectRepo); err != nil {
		return nil, err
	}

	// if the plugin is private, uninstall it
	if psid := pid.Scene(); psid != nil && *psid == sid {
		if err := i.pluginRepo.Remove(ctx, pl.ID()); err != nil {
			return nil, err
		}
		if ps := pl.PropertySchemas(); len(ps) > 0 {
			if err := i.propertySchemaRepo.RemoveAll(ctx, ps); err != nil {
				return nil, err
			}
		}
		if err := i.file.RemovePlugin(ctx, pl.ID()); err != nil {
			return nil, err
		}
	}

	tx.Commit()
	return scene, nil
}

func (i *Scene) UpgradePlugin(ctx context.Context, sid id.SceneID, oldPluginID, newPluginID id.PluginID, operator *usecase.Operator) (_ *scene.Scene, err error) {
	tx, err := i.transaction.Begin(ctx)
	if err != nil {
		return
	}

	ctx = tx.Context()
	defer func() {
		if err2 := tx.End(ctx); err == nil && err2 != nil {
			err = err2
		}
	}()

	s, err := i.sceneRepo.FindByID(ctx, sid)
	if err != nil {
		return nil, err
	}
	if err := i.CanWriteWorkspace(s.Workspace(), operator); err != nil {
		return nil, err
	}

	if oldPluginID.IsNil() || newPluginID.IsNil() || oldPluginID.Equal(newPluginID) || !oldPluginID.NameEqual(newPluginID) {
		return nil, interfaces.ErrCannotUpgradeToPlugin
	}

	if !s.Plugins().Has(oldPluginID) {
		return nil, interfaces.ErrPluginNotInstalled
	}

	if plugin, err := i.pluginCommon().GetOrDownloadPlugin(ctx, newPluginID); err != nil {
		return nil, err
	} else if plugin == nil {
		return nil, ErrPluginNotFound
	}

	pluginMigrator := sceneops.PluginMigrator{
		Property:       repo.PropertyLoaderFrom(i.propertyRepo),
		PropertySchema: repo.PropertySchemaLoaderFrom(i.propertySchemaRepo),
		Plugin:         repo.PluginLoaderFrom(i.pluginRepo),
	}

	result, err := pluginMigrator.MigratePlugins(ctx, s, oldPluginID, newPluginID)
	if err != nil {
		return nil, err
	}

	if err := i.sceneRepo.Save(ctx, result.Scene); err != nil {
		return nil, err
	}
	if err := i.propertyRepo.SaveAll(ctx, result.Properties); err != nil {
		return nil, err
	}
	if err := i.propertyRepo.RemoveAll(ctx, result.RemovedProperties); err != nil {
		return nil, err
	}

	if err := updateProjectUpdatedAtByID(ctx, result.Scene.Project(), i.projectRepo); err != nil {
		return nil, err
	}

	tx.Commit()
	return result.Scene, err
}
