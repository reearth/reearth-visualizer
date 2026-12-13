package interactor

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"time"

	"github.com/reearth/reearth/server/internal/usecase"
	"github.com/reearth/reearth/server/internal/usecase/interfaces"
	"github.com/reearth/reearth/server/pkg/id"
	"github.com/reearth/reearth/server/pkg/plugin"
	"github.com/reearth/reearth/server/pkg/plugin/manifest"
	"github.com/reearth/reearth/server/pkg/plugin/pluginpack"
	"github.com/reearth/reearth/server/pkg/plugin/repourl"
	"github.com/reearth/reearth/server/pkg/property"
	"github.com/reearth/reearth/server/pkg/scene"
	"github.com/reearth/reearthx/rerror"
)

var pluginPackageSizeLimit int64 = 10 * 1024 * 1024 // 10MB

// remotePluginClient is hardened for fetching user-supplied URLs (REL-03).
// ResponseHeaderTimeout ensures we fail fast if a server is slow to send headers
// (time-to-first-byte), complementing the overall Client.Timeout which covers
// the full request lifecycle.
// See: https://github.com/eukarya-inc/compliance/issues/7
var remotePluginClient = &http.Client{
	Timeout: 30 * time.Second,
	Transport: &http.Transport{
		Proxy:                 http.ProxyFromEnvironment,
		DialContext:           (&net.Dialer{Timeout: 5 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
		TLSHandshakeTimeout:   5 * time.Second,
		ResponseHeaderTimeout: 10 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
		IdleConnTimeout:       90 * time.Second,
		MaxIdleConns:          100,
		MaxIdleConnsPerHost:   10,
		DisableCompression:    true,
	},
	CheckRedirect: func(_ *http.Request, via []*http.Request) error {
		if len(via) >= 5 {
			return errors.New("too many redirects")
		}
		return nil
	},
}

func (i *Plugin) Upload(ctx context.Context, r io.Reader, sid id.SceneID, operator *usecase.Operator) (_ *plugin.Plugin, _ *scene.Scene, err error) {
	if err := i.CanWriteScene(sid, operator); err != nil {
		return nil, nil, err
	}

	p, err := pluginpack.PackageFromZip(r, &sid, pluginPackageSizeLimit)
	if err != nil {
		return nil, nil, &rerror.Error{
			Label:    interfaces.ErrInvalidPluginPackage,
			Err:      err,
			Separate: true,
		}
	}

	return i.upload(ctx, p, sid, operator)
}

func (i *Plugin) UploadFromRemote(ctx context.Context, u *url.URL, sid id.SceneID, operator *usecase.Operator) (_ *plugin.Plugin, _ *scene.Scene, err error) {
	if err := i.CanWriteScene(sid, operator); err != nil {
		return nil, nil, err
	}

	ru, err := repourl.New(u)
	if err != nil {
		return nil, nil, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, ru.ArchiveURL().String(), nil)
	if err != nil {
		return nil, nil, interfaces.ErrInvalidPluginPackage
	}

	res, err := remotePluginClient.Do(req)
	if err != nil {
		return nil, nil, interfaces.ErrInvalidPluginPackage
	}
	defer func() {
		_ = res.Body.Close()
	}()
	if res.StatusCode != http.StatusOK {
		return nil, nil, interfaces.ErrInvalidPluginPackage
	}

	p, err := pluginpack.PackageFromZip(io.LimitReader(res.Body, pluginPackageSizeLimit), &sid, pluginPackageSizeLimit)
	if err != nil {
		_ = res.Body.Close()
		return nil, nil, &rerror.Error{
			Label:    interfaces.ErrInvalidPluginPackage,
			Err:      err,
			Separate: true,
		}
	}

	return i.upload(ctx, p, sid, operator)
}

func (i *Plugin) upload(ctx context.Context, p *pluginpack.Package, sid id.SceneID, operator *usecase.Operator) (_ *plugin.Plugin, _ *scene.Scene, err error) {
	if err := i.CanWriteScene(sid, operator); err != nil {
		return nil, nil, err
	}

	s, err := i.sceneRepo.FindByID(ctx, sid)
	if err != nil {
		return nil, nil, err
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

	var oldPManifest *manifest.Manifest
	newpid := p.Manifest.Plugin.ID()
	oldpid := s.Plugins().PluginByName(newpid.Name()).PluginRef()

	// if the old plugin is public, it should not be deleted
	if oldpid != nil && oldpid.Scene() == nil {
		return nil, nil, interfaces.ErrPluginAlreadyInstalled
	}

	if oldpid != nil {
		oldPlugin, err := i.pluginRepo.FindByID(ctx, *oldpid)
		if err != nil {
			return nil, nil, err
		}

		oldPManifest2, err := i.pluginManifestFromPlugin(ctx, oldPlugin)
		if err != nil {
			return nil, nil, err
		}
		oldPManifest = &oldPManifest2
	}

	if err := updateProjectUpdatedAtByID(ctx, s.Project(), i.projectRepo); err != nil {
		return nil, nil, err
	}

	// new (oldpid == nil): upload files, save plugin and properties -> install
	// same (oldpid.Equal(newpid)): delete old files -> upload files, save plugin and property schemas -> migrate
	// diff (!oldpid.Equal(newpid)): upload files, save plugin and property schemas -> migrate -> delete old files
	//
	// Known issue (REL-07, eukarya-inc/compliance#176): the same-version delete below isn't
	// covered by the Mongo transaction, so if the upload that follows fails partway, the old
	// files are already gone and the plugin ends up with none. We're not fixing this with a
	// simple reorder because uploading new files first (same plugin ID = same storage prefix)
	// would leave old and new files mixed on a failure instead, which isn't acceptable either.
	// The real fix needs a staged-prefix-plus-pointer-flip design (write new files under a
	// fresh revisioned path, flip over once upload succeeds, then clean up the old path) and
	// is planned as a follow-up rather than done here.

	if oldpid != nil && oldpid.Equal(newpid) {
		// same only: delete old files
		if err := i.file.RemovePlugin(ctx, *oldpid); err != nil {
			return nil, nil, err
		}
	}

	if err := i.pluginCommon().SavePluginPack(ctx, p); err != nil {
		return nil, nil, err
	}

	if err := i.pluginRepo.Save(ctx, p.Manifest.Plugin); err != nil {
		return nil, nil, err
	}

	if oldPManifest == nil {
		// new: install plugin
		if err := i.installScenePlugin(ctx, p, s); err != nil {
			return nil, nil, err
		}
	} else {
		// same, diff: migrate
		if err := i.migrateScenePlugin(ctx, *oldPManifest, p, s); err != nil {
			return nil, nil, err
		}
	}

	if oldpid != nil && oldPManifest != nil && !oldpid.Equal(newpid) {
		// diff only: delete old files
		if err := i.file.RemovePlugin(ctx, *oldpid); err != nil {
			return nil, nil, err
		}

		if oldpid.Scene() != nil {
			// remove old scene plugin
			if err := i.pluginRepo.Remove(ctx, *oldpid); err != nil {
				return nil, nil, err
			}
			if ps := oldPManifest.Plugin.PropertySchemas(); len(ps) > 0 {
				if err := i.propertySchemaRepo.RemoveAll(ctx, ps); err != nil {
					return nil, nil, err
				}
			}
		}
	}

	tx.Commit()
	return p.Manifest.Plugin, s, nil
}

// installScenePlugin installs the plugin to the scene
func (i *Plugin) installScenePlugin(ctx context.Context, p *pluginpack.Package, s *scene.Scene) (err error) {
	var ppid *id.PropertyID
	var pp *property.Property
	if psid := p.Manifest.Plugin.Schema(); psid != nil {
		pp, err = property.New().NewID().Schema(*psid).Build()
		if err != nil {
			return err
		}
	}

	if !s.Plugins().Add(scene.NewPlugin(p.Manifest.Plugin.ID(), ppid)) {
		return interfaces.ErrPluginAlreadyInstalled
	}

	if pp != nil {
		if err := i.propertyRepo.Save(ctx, pp); err != nil {
			return err
		}
	}
	if err := i.sceneRepo.Save(ctx, s); err != nil {
		return err
	}
	return nil
}

func (i *Plugin) migrateScenePlugin(ctx context.Context, oldm manifest.Manifest, p *pluginpack.Package, s *scene.Scene) (err error) {
	if oldm.Plugin == nil || p.Manifest == nil {
		return nil
	}

	diff := manifest.DiffFrom(oldm, *p.Manifest)
	updatedProperties := property.List{}

	// update scene
	var spp *id.PropertyID
	if to := diff.PropertySchemaDiff.To; !to.IsNil() && diff.PropertySchemaDiff.From.IsNil() {
		// new plugin property
		p, err := property.New().NewID().Scene(s.ID()).Schema(to).Build()
		if err != nil {
			return err
		}
		spp = p.ID().Ref()
		updatedProperties = append(updatedProperties, p)
	}

	if sp := s.Plugins().Plugin(diff.From); sp != nil && sp.Property() != nil && diff.PropertySchemaDeleted {
		// plugin property should be removed
		if err := i.propertyRepo.Remove(ctx, *sp.Property()); err != nil {
			return err
		}
	}

	s.Widgets().UpgradePlugin(diff.From, diff.To)
	s.Plugins().Upgrade(diff.From, diff.To, spp, diff.PropertySchemaDeleted)

	// delete layers, blocks and widgets
	for _, e := range diff.DeletedExtensions {
		deletedProperties, err := i.deleteLayersByPluginExtension(ctx, diff.From, &e.ExtensionID)
		if err != nil {
			return err
		}

		if deletedProperties2, err := i.deleteBlocksByPluginExtension(ctx, diff.From, &e.ExtensionID); err != nil {
			return err
		} else {
			deletedProperties = append(deletedProperties, deletedProperties2...)
		}

		deletedProperties = append(deletedProperties, s.Widgets().RemoveAllByPlugin(diff.From, e.ExtensionID.Ref())...)

		if len(deletedProperties) > 0 {
			if err := i.propertyRepo.RemoveAll(ctx, deletedProperties); err != nil {
				return err
			}
		}
	}

	if err := i.sceneRepo.Save(ctx, s); err != nil {
		return err
	}

	// migrate properties
	updatedPropertySchemas := diff.PropertySchmaDiffs()
	updatedPropertySchemaIDs := updatedPropertySchemas.FromSchemas()
	pl, err := i.propertyRepo.FindBySchema(ctx, updatedPropertySchemaIDs, s.ID())
	if err != nil {
		return err
	}
	for _, p := range pl {
		if e := updatedPropertySchemas.FindByFrom(p.Schema()); e != nil && e.Migrate(p) {
			updatedProperties = append(updatedProperties, p)
		}
	}
	if len(updatedProperties) > 0 {
		if err := i.propertyRepo.SaveAll(ctx, updatedProperties); err != nil {
			return err
		}
	}

	if err := i.propertyRepo.UpdateSchemaPlugin(ctx, diff.From, diff.To, s.ID()); err != nil {
		return err
	}

	// delete unused schemas and properties
	if deleted := diff.DeletedPropertySchemas(); len(deleted) > 0 {
		if err := i.propertySchemaRepo.RemoveAll(ctx, deleted); err != nil {
			return err
		}
	}

	return nil
}

func (i *Plugin) deleteLayersByPluginExtension(ctx context.Context, p id.PluginID, e *id.PluginExtensionID) ([]id.PropertyID, error) {
	return []id.PropertyID{}, nil
}

func (i *Plugin) deleteBlocksByPluginExtension(ctx context.Context, p id.PluginID, e *id.PluginExtensionID) ([]id.PropertyID, error) {
	return []id.PropertyID{}, nil
}

func (i *Plugin) pluginManifestFromPlugin(ctx context.Context, p *plugin.Plugin) (manifest.Manifest, error) {
	schemas, err := i.propertySchemaRepo.FindByIDs(ctx, p.PropertySchemas())
	if err != nil {
		return manifest.Manifest{}, err
	}

	var s *property.Schema
	if ps := p.Schema(); ps != nil {
		s = schemas.Find(*ps)
	}

	return manifest.Manifest{
		Plugin:          p,
		ExtensionSchema: schemas,
		Schema:          s,
	}, nil
}
